import { DRAWDOWN_BRACKETS } from '../constants/drawdown-brackets';
import { Asset } from '../models/asset.model';
import { PortfolioSettings } from '../models/portfolio.model';
import {
  calculateAllocations,
  calculateDrawdown,
  calculatePoints,
  distributeLargestRemainder,
  getTramoInfo,
} from './dca-engine';

describe('Pure DCA Engine', () => {
  const mockSettings: PortfolioSettings = {
    totalBudget: 600,
    equityPercentage: 90,
    safeHavenPercentage: 10,
    equityFixedBaseRatio: 50,
    equityDynamicRatio: 50,
    roundingMode: 'exact_integer',
    apiSettings: {
      provider: 'yahoo_cors',
      apiKey: '',
      corsProxyUrl: '',
      customProxyUrlTemplate: '',
    },
  };

  const mockAssets: Asset[] = [
    {
      id: '1',
      isin: 'LU1',
      ticker: 'EQ1',
      name: 'Equity 1 (At ATH)',
      category: 'equity',
      baseWeightPercentage: 50,
      currentPrice: 100,
      athPrice: 100,
    },
    {
      id: '2',
      isin: 'LU2',
      ticker: 'EQ2',
      name: 'Equity 2 (15% drop)',
      category: 'equity',
      baseWeightPercentage: 30,
      currentPrice: 85,
      athPrice: 100,
    },
    {
      id: '3',
      isin: 'LU3',
      ticker: 'EQ3',
      name: 'Equity 3 (3% drop)',
      category: 'equity',
      baseWeightPercentage: 20,
      currentPrice: 97,
      athPrice: 100,
    },
    {
      id: '4',
      isin: 'LU4',
      ticker: 'GOLD',
      name: 'Physical Gold',
      category: 'safe_haven',
      baseWeightPercentage: 100,
      currentPrice: 50,
      athPrice: 50,
    },
  ];

  describe('calculatePoints', () => {
    it('should assign momentum, transition, and drawdown points matching DRAWDOWN_BRACKETS', () => {
      expect(calculatePoints(-1.0)).toBe(16);
      expect(calculatePoints(0)).toBe(16);
      expect(calculatePoints(2.0)).toBe(16);
      expect(calculatePoints(2.1)).toBe(4);
      expect(calculatePoints(5.0)).toBe(4);
      expect(calculatePoints(5.1)).toBe(15);
      expect(calculatePoints(10.0)).toBe(15);
      expect(calculatePoints(10.1)).toBe(17);
      expect(calculatePoints(15.0)).toBe(17);
      expect(calculatePoints(15.1)).toBe(20);
      expect(calculatePoints(20.0)).toBe(20);
      expect(calculatePoints(20.1)).toBe(25);
      expect(calculatePoints(25.0)).toBe(25);
      expect(calculatePoints(25.1)).toBe(35);
      expect(calculatePoints(30.0)).toBe(35);
      expect(calculatePoints(30.1)).toBe(50);
      expect(calculatePoints(35.0)).toBe(50);
      expect(calculatePoints(35.1)).toBe(75);
    });

    it('should keep calculatePoints and getTramoInfo aligned with DRAWDOWN_BRACKETS', () => {
      for (const bracket of DRAWDOWN_BRACKETS) {
        const sampleDrawdown = bracket.maxDrawdown ?? 50;
        expect(calculatePoints(sampleDrawdown)).toBe(bracket.points);
        expect(getTramoInfo(sampleDrawdown)).toEqual(bracket.tramo);
      }
    });
  });

  describe('calculateDrawdown', () => {
    it('should compute drawdown percentage and return 0 when ATH is invalid', () => {
      expect(calculateDrawdown(90, 100)).toBe(10);
      expect(calculateDrawdown(80, 100)).toBe(20);
      expect(calculateDrawdown(100, 100)).toBe(0);
      expect(calculateDrawdown(50, 0)).toBe(0);
    });
  });

  describe('distributeLargestRemainder', () => {
    it('should distribute integer remainders to match targetUnits exactly', () => {
      const distributed = distributeLargestRemainder([10.4, 10.4, 9.2], 30, 1);
      expect(distributed.reduce((sum, n) => sum + n, 0)).toBe(30);
      expect(distributed).toEqual([11, 10, 9]);
    });

    it('should return empty array when no amounts are provided', () => {
      expect(distributeLargestRemainder([], 100, 1)).toEqual([]);
    });
  });

  describe('calculateAllocations', () => {
    it('should guarantee exact budget match in integer and cents rounding modes', () => {
      const integerSummary = calculateAllocations(mockAssets, mockSettings);
      expect(integerSummary.allocatedBudget).toBe(600);
      expect(integerSummary.unallocatedRemainder).toBe(0);
      expect(integerSummary.isExactMatch).toBe(true);

      const eq1 = integerSummary.allocations.find((a) => a.asset.ticker === 'EQ1');
      expect(eq1?.points).toBe(16);
      expect(eq1?.extraAllocation).toBeGreaterThan(0);

      const oddSummary = calculateAllocations(mockAssets, { ...mockSettings, totalBudget: 733 });
      expect(oddSummary.allocatedBudget).toBe(733);
      expect(oddSummary.isExactMatch).toBe(true);

      const centsSummary = calculateAllocations(mockAssets, {
        ...mockSettings,
        roundingMode: 'exact_cents',
      });
      expect(centsSummary.allocatedBudget).toBe(600);
      expect(centsSummary.isExactMatch).toBe(true);
    });

    it('should warn when category weights do not sum to 100%', () => {
      const imbalanced: Asset[] = [
        { ...mockAssets[0], baseWeightPercentage: 50 },
        { ...mockAssets[1], baseWeightPercentage: 30 },
      ];

      const summary = calculateAllocations(imbalanced, mockSettings);
      expect(summary.equityWeightSum).toBe(80);
      expect(summary.isEquityWeightValid).toBe(false);
      expect(summary.weightWarnings[0]).toContain('Renta Variable suman 80%');
    });

    it('should reassign orphan category budget and normalize ratios', () => {
      const equityOnly = mockAssets.filter((a) => a.category === 'equity');
      const eqSummary = calculateAllocations(equityOnly, mockSettings);
      expect(eqSummary.equityBudget).toBe(600);
      expect(eqSummary.safeHavenBudget).toBe(0);
      expect(eqSummary.isExactMatch).toBe(true);
      expect(eqSummary.budgetNotices.length).toBe(1);

      const safeHavenOnly = mockAssets.filter((a) => a.category === 'safe_haven');
      const goldSummary = calculateAllocations(safeHavenOnly, mockSettings);
      expect(goldSummary.equityBudget).toBe(0);
      expect(goldSummary.safeHavenBudget).toBe(600);
      expect(goldSummary.isExactMatch).toBe(true);
      expect(goldSummary.budgetNotices.length).toBe(1);

      const unnormalized = calculateAllocations(mockAssets, {
        ...mockSettings,
        equityPercentage: 60,
        safeHavenPercentage: 20,
        equityFixedBaseRatio: 30,
        equityDynamicRatio: 30,
      });
      expect(unnormalized.allocatedBudget).toBe(600);
      expect(unnormalized.isExactMatch).toBe(true);
    });
  });
});
