import { Injectable, inject, computed } from '@angular/core';
import { StorageService } from './storage.service';
import { Asset } from '../models/asset.model';
import {
  AssetAllocation,
  PortfolioSummary,
  PortfolioSettings,
  TramoInfo,
} from '../models/portfolio.model';
import { SAFE_HAVEN_TRAMO, findDrawdownBracket } from '../constants/drawdown-brackets';

interface CategoryBudgets {
  equityBudget: number;
  safeHavenBudget: number;
  budgetNotices: string[];
}

interface EquityPools {
  fixedEquityPool: number;
  dynamicEquityPool: number;
}

type TheoreticalAllocation = Omit<AssetAllocation, 'finalAllocation' | 'portfolioWeightPercentage'>;

const roundTo2 = (value: number): number => Math.round(value * 100) / 100;

@Injectable({
  providedIn: 'root',
})
export class DcaEngineService {
  private readonly storage = inject(StorageService);

  readonly assets = this.storage.assets;
  readonly settings = this.storage.settings;

  /**
   * Main reactive signal computing the tactical allocation and balance KPIs
   */
  readonly summary = computed<PortfolioSummary>(() =>
    this.calculateAllocations(this.assets(), this.settings()),
  );

  calculatePoints(drawdownPercentage: number): number {
    return findDrawdownBracket(drawdownPercentage).points;
  }

  getTramoInfo(drawdownPercentage: number): TramoInfo {
    return findDrawdownBracket(drawdownPercentage).tramo;
  }

  /**
   * Computes the drawdown percentage from ATH.
   * Formula: ((ATH - Current Price) / ATH) * 100
   */
  calculateDrawdown(currentPrice: number, athPrice: number): number {
    if (athPrice <= 0) return 0;
    return roundTo2(((athPrice - currentPrice) / athPrice) * 100);
  }

  /**
   * Core algorithm distributing fixed and dynamic pools with exact balancing.
   */
  calculateAllocations(assets: Asset[], settings: PortfolioSettings): PortfolioSummary {
    const totalBudget = Math.max(0, settings.totalBudget);

    if (assets.length === 0 || totalBudget <= 0) {
      return this.emptySummary(totalBudget);
    }

    const equityAssets = assets.filter((a) => a.category === 'equity');
    const safeHavenAssets = assets.filter((a) => a.category === 'safe_haven');

    const { equityBudget, safeHavenBudget, budgetNotices } = this.splitCategoryBudgets(
      totalBudget,
      settings,
      equityAssets.length > 0,
      safeHavenAssets.length > 0,
    );
    const { fixedEquityPool, dynamicEquityPool } = this.splitEquityPools(equityBudget, settings);

    const equityWeightSum = this.sumWeights(equityAssets);
    const safeHavenWeightSum = this.sumWeights(safeHavenAssets);

    const isEquityWeightValid = equityAssets.length === 0 || Math.abs(equityWeightSum - 100) < 0.01;
    const isSafeHavenWeightValid =
      safeHavenAssets.length === 0 || Math.abs(safeHavenWeightSum - 100) < 0.01;

    const weightWarnings: string[] = [];
    if (!isEquityWeightValid) {
      weightWarnings.push(
        `Las ponderaciones de Renta Variable suman ${equityWeightSum}% (deben sumar 100%).`,
      );
    }
    if (!isSafeHavenWeightValid) {
      weightWarnings.push(
        `Las ponderaciones de Oro / Refugio suman ${safeHavenWeightSum}% (deben sumar 100%).`,
      );
    }

    const allTheoretical = [
      ...this.calculateEquityAllocations(
        equityAssets,
        equityWeightSum,
        fixedEquityPool,
        dynamicEquityPool,
      ),
      ...this.calculateSafeHavenAllocations(safeHavenAssets, safeHavenWeightSum, safeHavenBudget),
    ];

    const multiplier = settings.roundingMode === 'exact_integer' ? 1 : 100;
    const finalUnits = this.distributeLargestRemainder(
      allTheoretical.map((item) => item.theoreticalAllocation),
      Math.round(totalBudget * multiplier),
      multiplier,
    );

    const allocations: AssetAllocation[] = allTheoretical.map((item, index) => {
      const finalAllocation = finalUnits[index] / multiplier;
      return {
        ...item,
        finalAllocation,
        portfolioWeightPercentage: roundTo2((finalAllocation / totalBudget) * 100),
      };
    });

    const allocatedBudget = roundTo2(allocations.reduce((acc, a) => acc + a.finalAllocation, 0));
    const roundedTarget = roundTo2(totalBudget);
    const unallocatedRemainder = roundTo2(roundedTarget - allocatedBudget);

    return {
      totalBudget: roundedTarget,
      allocatedBudget,
      unallocatedRemainder,
      isExactMatch: Math.abs(unallocatedRemainder) < 0.0001,
      equityBudget: roundTo2(equityBudget),
      equityAllocated: roundTo2(this.sumAllocated(allocations, 'equity')),
      safeHavenBudget: roundTo2(safeHavenBudget),
      safeHavenAllocated: roundTo2(this.sumAllocated(allocations, 'safe_haven')),
      allocations,
      equityWeightSum,
      safeHavenWeightSum,
      isEquityWeightValid,
      isSafeHavenWeightValid,
      weightWarnings,
      budgetNotices,
    };
  }

  /**
   * Splits the budget between categories. Percentages are normalized so they always
   * cover 100% of the budget, and a category without assets hands its share to the other
   * one so no capital is left orphaned.
   */
  private splitCategoryBudgets(
    totalBudget: number,
    settings: PortfolioSettings,
    hasEquity: boolean,
    hasSafeHaven: boolean,
  ): CategoryBudgets {
    const equityPct = Math.max(0, settings.equityPercentage);
    const safeHavenPct = Math.max(0, settings.safeHavenPercentage);
    const pctSum = equityPct + safeHavenPct;
    let equityShare = pctSum > 0 ? equityPct / pctSum : 1;
    const budgetNotices: string[] = [];

    if (!hasSafeHaven && equityShare < 1) {
      budgetNotices.push(
        `No hay activos de Oro / Refugio: su ${roundTo2((1 - equityShare) * 100)}% del presupuesto se asigna a Renta Variable.`,
      );
      equityShare = 1;
    } else if (!hasEquity && equityShare > 0) {
      budgetNotices.push(
        `No hay activos de Renta Variable: su ${roundTo2(equityShare * 100)}% del presupuesto se asigna a Oro / Refugio.`,
      );
      equityShare = 0;
    }

    const equityBudget = totalBudget * equityShare;
    return { equityBudget, safeHavenBudget: totalBudget - equityBudget, budgetNotices };
  }

  private splitEquityPools(equityBudget: number, settings: PortfolioSettings): EquityPools {
    const fixedRatio = Math.max(0, settings.equityFixedBaseRatio);
    const dynamicRatio = Math.max(0, settings.equityDynamicRatio);
    const ratioSum = fixedRatio + dynamicRatio;
    const fixedShare = ratioSum > 0 ? fixedRatio / ratioSum : 1;
    const fixedEquityPool = equityBudget * fixedShare;
    return { fixedEquityPool, dynamicEquityPool: equityBudget - fixedEquityPool };
  }

  private calculateEquityAllocations(
    equityAssets: Asset[],
    equityWeightSum: number,
    fixedEquityPool: number,
    dynamicEquityPool: number,
  ): TheoreticalAllocation[] {
    const intermediate = equityAssets.map((asset) => {
      const drawdown = this.calculateDrawdown(asset.currentPrice, asset.athPrice);
      const bracket = findDrawdownBracket(drawdown);
      const weight = Math.max(0, asset.baseWeightPercentage || 0);
      const baseShare =
        equityWeightSum > 0 ? weight / equityWeightSum : 1 / Math.max(1, equityAssets.length);

      return {
        asset,
        drawdown,
        bracket,
        weightedValue: bracket.points * weight,
        baseShare,
        baseAllocation: fixedEquityPool * baseShare,
      };
    });

    const totalWeightedPoints = intermediate.reduce((acc, item) => acc + item.weightedValue, 0);

    return intermediate.map((item) => {
      const dynamicShare =
        totalWeightedPoints > 0 ? item.weightedValue / totalWeightedPoints : item.baseShare;
      const extraAllocation = dynamicEquityPool * dynamicShare;

      return {
        asset: item.asset,
        drawdownPercentage: item.drawdown,
        points: item.bracket.points,
        tramo: item.bracket.tramo,
        weightedValue: item.weightedValue,
        dynamicPoolPercentage: roundTo2(dynamicShare * 100),
        baseAllocation: item.baseAllocation,
        extraAllocation,
        theoreticalAllocation: item.baseAllocation + extraAllocation,
      };
    });
  }

  private calculateSafeHavenAllocations(
    safeHavenAssets: Asset[],
    safeHavenWeightSum: number,
    safeHavenBudget: number,
  ): TheoreticalAllocation[] {
    return safeHavenAssets.map((asset) => {
      const weight = Math.max(0, asset.baseWeightPercentage || 0);
      const baseShare =
        safeHavenWeightSum > 0
          ? weight / safeHavenWeightSum
          : 1 / Math.max(1, safeHavenAssets.length);
      const baseAllocation = safeHavenBudget * baseShare;

      return {
        asset,
        drawdownPercentage: this.calculateDrawdown(asset.currentPrice, asset.athPrice),
        points: 0,
        tramo: SAFE_HAVEN_TRAMO,
        weightedValue: 0,
        dynamicPoolPercentage: 0,
        baseAllocation,
        extraAllocation: 0,
        theoreticalAllocation: baseAllocation,
      };
    });
  }

  /**
   * Hare-Niemeyer (largest remainder) rounding: floors every amount to whole units and
   * hands the remaining units, one by one, to the largest fractional remainders.
   */
  private distributeLargestRemainder(
    amounts: number[],
    targetUnits: number,
    multiplier: number,
  ): number[] {
    const items = amounts.map((amount, index) => {
      const units = amount * multiplier;
      const lowerUnits = Math.floor(units);
      return { index, lowerUnits, remainder: units - lowerUnits, amount };
    });

    const result = items.map((it) => it.lowerUnits);
    if (items.length === 0) return result;

    const byRemainderDesc = [...items].sort((a, b) =>
      Math.abs(b.remainder - a.remainder) > 0.000001
        ? b.remainder - a.remainder
        : b.amount - a.amount,
    );

    let deficit = targetUnits - result.reduce((acc, units) => acc + units, 0);

    for (let i = 0; deficit > 0; i++) {
      result[byRemainderDesc[i % byRemainderDesc.length].index]++;
      deficit--;
    }

    const byRemainderAsc = [...byRemainderDesc].reverse();
    for (let i = 0; deficit < 0 && i < byRemainderAsc.length * 2; i++) {
      const idx = byRemainderAsc[i % byRemainderAsc.length].index;
      if (result[idx] > 0) {
        result[idx]--;
        deficit++;
      }
    }

    return result;
  }

  private sumWeights(assets: Asset[]): number {
    return roundTo2(assets.reduce((acc, a) => acc + Math.max(0, a.baseWeightPercentage || 0), 0));
  }

  private sumAllocated(allocations: AssetAllocation[], category: Asset['category']): number {
    return allocations
      .filter((a) => a.asset.category === category)
      .reduce((acc, a) => acc + a.finalAllocation, 0);
  }

  private emptySummary(totalBudget: number): PortfolioSummary {
    return {
      totalBudget,
      allocatedBudget: 0,
      unallocatedRemainder: 0,
      isExactMatch: true,
      equityBudget: 0,
      equityAllocated: 0,
      safeHavenBudget: 0,
      safeHavenAllocated: 0,
      allocations: [],
      equityWeightSum: 0,
      safeHavenWeightSum: 0,
      isEquityWeightValid: true,
      isSafeHavenWeightValid: true,
      weightWarnings: [],
      budgetNotices: [],
    };
  }
}
