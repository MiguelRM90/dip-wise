import { SAFE_HAVEN_TRAMO, findDrawdownBracket } from '../constants/drawdown-brackets';
import { UI_MESSAGES } from '../constants/ui-messages';
import { Asset } from '../models/asset.model';
import {
  AssetAllocation,
  PortfolioSettings,
  PortfolioSummary,
  TramoInfo,
} from '../models/portfolio.model';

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

export function calculatePoints(drawdownPercentage: number): number {
  return findDrawdownBracket(drawdownPercentage).points;
}

export function getTramoInfo(drawdownPercentage: number): TramoInfo {
  return findDrawdownBracket(drawdownPercentage).tramo;
}

/**
 * Computes the drawdown percentage from ATH: ((ATH - Current Price) / ATH) * 100.
 */
export function calculateDrawdown(currentPrice: number, athPrice: number): number {
  if (athPrice <= 0) return 0;
  return roundTo2(((athPrice - currentPrice) / athPrice) * 100);
}

/**
 * Hare-Niemeyer (largest remainder) rounding: floors every amount to whole units and
 * hands the remaining units, one by one, to the largest fractional remainders.
 */
export function distributeLargestRemainder(
  amounts: readonly number[],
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

export function calculateAllocations(
  assets: readonly Asset[],
  settings: PortfolioSettings,
): PortfolioSummary {
  const totalBudget = Math.max(0, settings.totalBudget);

  if (assets.length === 0 || totalBudget <= 0) {
    return emptySummary(totalBudget);
  }

  const equityAssets = assets.filter((a) => a.category === 'equity');
  const safeHavenAssets = assets.filter((a) => a.category === 'safe_haven');

  const { equityBudget, safeHavenBudget, budgetNotices } = splitCategoryBudgets(
    totalBudget,
    settings,
    equityAssets.length > 0,
    safeHavenAssets.length > 0,
  );
  const { fixedEquityPool, dynamicEquityPool } = splitEquityPools(equityBudget, settings);

  const equityWeightSum = sumWeights(equityAssets);
  const safeHavenWeightSum = sumWeights(safeHavenAssets);

  const isEquityWeightValid = equityAssets.length === 0 || Math.abs(equityWeightSum - 100) < 0.01;
  const isSafeHavenWeightValid =
    safeHavenAssets.length === 0 || Math.abs(safeHavenWeightSum - 100) < 0.01;

  const weightWarnings: string[] = [];
  if (!isEquityWeightValid) {
    weightWarnings.push(UI_MESSAGES.dca.equityWeightWarning(equityWeightSum));
  }
  if (!isSafeHavenWeightValid) {
    weightWarnings.push(UI_MESSAGES.dca.safeHavenWeightWarning(safeHavenWeightSum));
  }

  const allTheoretical = [
    ...calculateEquityAllocations(
      equityAssets,
      equityWeightSum,
      fixedEquityPool,
      dynamicEquityPool,
    ),
    ...calculateSafeHavenAllocations(safeHavenAssets, safeHavenWeightSum, safeHavenBudget),
  ];

  const multiplier = settings.roundingMode === 'exact_integer' ? 1 : 100;
  const finalUnits = distributeLargestRemainder(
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
    equityAllocated: roundTo2(sumAllocated(allocations, 'equity')),
    safeHavenBudget: roundTo2(safeHavenBudget),
    safeHavenAllocated: roundTo2(sumAllocated(allocations, 'safe_haven')),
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
function splitCategoryBudgets(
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
    budgetNotices.push(UI_MESSAGES.dca.noSafeHavenBudgetNotice(roundTo2((1 - equityShare) * 100)));
    equityShare = 1;
  } else if (!hasEquity && equityShare > 0) {
    budgetNotices.push(UI_MESSAGES.dca.noEquityBudgetNotice(roundTo2(equityShare * 100)));
    equityShare = 0;
  }

  const equityBudget = totalBudget * equityShare;
  return { equityBudget, safeHavenBudget: totalBudget - equityBudget, budgetNotices };
}

function splitEquityPools(equityBudget: number, settings: PortfolioSettings): EquityPools {
  const fixedRatio = Math.max(0, settings.equityFixedBaseRatio);
  const dynamicRatio = Math.max(0, settings.equityDynamicRatio);
  const ratioSum = fixedRatio + dynamicRatio;
  const fixedShare = ratioSum > 0 ? fixedRatio / ratioSum : 1;
  const fixedEquityPool = equityBudget * fixedShare;
  return { fixedEquityPool, dynamicEquityPool: equityBudget - fixedEquityPool };
}

function calculateEquityAllocations(
  equityAssets: readonly Asset[],
  equityWeightSum: number,
  fixedEquityPool: number,
  dynamicEquityPool: number,
): TheoreticalAllocation[] {
  const intermediate = equityAssets.map((asset) => {
    const drawdown = calculateDrawdown(asset.currentPrice, asset.athPrice);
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

function calculateSafeHavenAllocations(
  safeHavenAssets: readonly Asset[],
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
      drawdownPercentage: calculateDrawdown(asset.currentPrice, asset.athPrice),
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

function sumWeights(assets: readonly Asset[]): number {
  return roundTo2(assets.reduce((acc, a) => acc + Math.max(0, a.baseWeightPercentage || 0), 0));
}

function sumAllocated(allocations: readonly AssetAllocation[], category: Asset['category']): number {
  return allocations
    .filter((a) => a.asset.category === category)
    .reduce((acc, a) => acc + a.finalAllocation, 0);
}

function emptySummary(totalBudget: number): PortfolioSummary {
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
