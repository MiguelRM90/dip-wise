import { TestBed } from '@angular/core/testing';
import { Asset } from '../models/asset.model';
import { DEFAULT_PORTFOLIO_SETTINGS, DEFAULT_SEED_ASSETS } from '../models/portfolio.model';
import { CURRENT_STORAGE_VERSION, PORTFOLIO_STORAGE_KEY } from '../utils/storage-migration.utils';
import { MAX_STORAGE_RAW_BYTES } from '../utils/storage-validation.utils';
import { PortfolioStore } from './portfolio.store';

describe('PortfolioStore', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('should seed default assets when localStorage has no entry', () => {
    const store = TestBed.inject(PortfolioStore);
    expect(store.assets().length).toBe(DEFAULT_SEED_ASSETS.length);
  });

  it('should persist an empty asset list in versioned storage and not reseed on reload', () => {
    const store = TestBed.inject(PortfolioStore);
    for (const asset of [...store.assets()]) {
      store.deleteAsset(asset.id);
    }
    TestBed.flushEffects();

    expect(store.assets()).toEqual([]);
    const persisted = JSON.parse(localStorage.getItem(PORTFOLIO_STORAGE_KEY)!) as {
      schemaVersion: number;
      assets: Asset[];
    };
    expect(persisted.schemaVersion).toBe(CURRENT_STORAGE_VERSION);
    expect(persisted.assets).toEqual([]);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const reloaded = TestBed.inject(PortfolioStore);
    expect(reloaded.assets()).toEqual([]);
  });

  it('should upsert by id only and not overwrite another asset with the same ISIN', () => {
    const store = TestBed.inject(PortfolioStore);
    const existing = store.assets()[0];
    const initialCount = store.assets().length;

    store.saveAsset({ ...existing, name: 'Updated Name' });
    expect(store.assets().length).toBe(initialCount);
    expect(store.assets().find((a) => a.id === existing.id)?.name).toBe('Updated Name');

    store.saveAsset({ ...existing, id: 'different-id', name: 'Second Entry' });
    expect(store.assets().length).toBe(initialCount + 1);
    expect(store.assets().find((a) => a.id === existing.id)?.name).toBe('Updated Name');
    expect(store.assets().find((a) => a.id === 'different-id')?.name).toBe('Second Entry');
  });

  it('should patch quote atomically, ignore unknown ids, drop stale tickers, and use Spanish status', () => {
    const store = TestBed.inject(PortfolioStore);
    const existing = store.assets()[0];
    const beforeRef = store.assets();

    expect(
      store.applyAssetQuoteResult(
        'non-existent',
        'IWDA.AS',
        { isin: 'X', ticker: 'IWDA.AS', price: 120, ath: 130, athSource: 'all_time', success: true },
        '2026-12-30T15:00:00.000Z',
      ),
    ).toBe(false);
    expect(store.assets()).toBe(beforeRef);

    expect(
      store.applyAssetQuoteResult(
        existing.id,
        'OTHER.DE',
        { isin: existing.isin, ticker: 'OTHER.DE', price: 500, ath: 500, athSource: 'all_time', success: true },
        '2026-12-30T15:00:00.000Z',
      ),
    ).toBe(false);
    expect(store.assets()).toBe(beforeRef);

    expect(
      store.applyAssetQuoteResult(
        existing.id,
        existing.ticker,
        {
          isin: existing.isin,
          ticker: existing.ticker,
          price: 112.5,
          ath: 125,
          athSource: 'all_time',
          currency: 'USD',
          success: true,
        },
        '2026-12-30T15:00:00.000Z',
      ),
    ).toBe(true);

    const patched = store.assets().find((a) => a.id === existing.id);
    expect(patched?.currentPrice).toBe(112.5);
    expect(patched?.athPrice).toBe(125);
    expect(patched?.currency).toBe('USD');
    expect(patched?.status).toBe('success');
    expect(patched?.statusMessage).toContain('Actualizado a las');
  });

  it('should replace portfolio and fall back to defaults when storage is invalid or oversized', () => {
    const store = TestBed.inject(PortfolioStore);
    store.replacePortfolio(
      [{ ...DEFAULT_SEED_ASSETS[0], id: 'custom-1' }],
      { ...DEFAULT_PORTFOLIO_SETTINGS, totalBudget: 900 },
    );
    expect(store.assets().length).toBe(1);
    expect(store.settings().totalBudget).toBe(900);

    store.resetToDefaults();
    expect(store.assets()).toEqual(DEFAULT_SEED_ASSETS);
    expect(store.settings()).toEqual(DEFAULT_PORTFOLIO_SETTINGS);

    localStorage.setItem(PORTFOLIO_STORAGE_KEY, 'x'.repeat(MAX_STORAGE_RAW_BYTES + 1));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const reloaded = TestBed.inject(PortfolioStore);
    expect(reloaded.assets()).toEqual(DEFAULT_SEED_ASSETS);
  });
});
