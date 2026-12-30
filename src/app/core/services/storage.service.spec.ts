import { TestBed } from '@angular/core/testing';
import { Asset } from '../models/asset.model';
import { DEFAULT_SEED_ASSETS } from '../models/portfolio.model';
import { StorageService } from './storage.service';

describe('StorageService', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('should seed default assets when localStorage has no entry', () => {
    const service = TestBed.inject(StorageService);
    expect(service.assets().length).toBe(DEFAULT_SEED_ASSETS.length);
  });

  it('should persist an empty asset list and not reseed on reload', () => {
    const service = TestBed.inject(StorageService);
    for (const asset of [...service.assets()]) {
      service.deleteAsset(asset.id);
    }
    TestBed.flushEffects();

    expect(service.assets()).toEqual([]);
    expect(localStorage.getItem('dipwise_assets')).toBe('[]');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const reloaded = TestBed.inject(StorageService);
    expect(reloaded.assets()).toEqual([]);
  });

  it('should upsert by id only and not overwrite another asset with the same ISIN', () => {
    const service = TestBed.inject(StorageService);
    const existing = service.assets()[0];
    const initialCount = service.assets().length;

    const updated: Asset = { ...existing, name: 'Updated Name' };
    service.saveAsset(updated);
    expect(service.assets().length).toBe(initialCount);
    expect(service.assets().find((a) => a.id === existing.id)?.name).toBe('Updated Name');

    const sameIsinDifferentId: Asset = {
      ...existing,
      id: 'different-id',
      name: 'Second Entry',
    };
    service.saveAsset(sameIsinDifferentId);
    expect(service.assets().length).toBe(initialCount + 1);
    expect(service.assets().find((a) => a.id === existing.id)?.name).toBe('Updated Name');
    expect(service.assets().find((a) => a.id === 'different-id')?.name).toBe('Second Entry');
  });

  it('should patch quote atomically, ignore unknown ids, and drop stale ticker quotes', () => {
    const service = TestBed.inject(StorageService);
    const existing = service.assets()[0];
    const beforeRef = service.assets();

    const unknownApplied = service.applyAssetQuoteResult(
      'non-existent',
      'IWDA.AS',
      { isin: 'X', ticker: 'IWDA.AS', price: 120, ath: 130, athSource: 'all_time', success: true },
      '2026-12-30T15:00:00.000Z',
    );
    expect(unknownApplied).toBe(false);
    expect(service.assets()).toBe(beforeRef);

    const staleApplied = service.applyAssetQuoteResult(
      existing.id,
      'OTHER.DE',
      { isin: existing.isin, ticker: 'OTHER.DE', price: 500, ath: 500, athSource: 'all_time', success: true },
      '2026-12-30T15:00:00.000Z',
    );
    expect(staleApplied).toBe(false);
    expect(service.assets()).toBe(beforeRef);

    const validApplied = service.applyAssetQuoteResult(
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
    );
    expect(validApplied).toBe(true);
    const patched = service.assets().find((a) => a.id === existing.id);
    expect(patched?.currentPrice).toBe(112.5);
    expect(patched?.athPrice).toBe(125);
    expect(patched?.currency).toBe('USD');
    expect(patched?.status).toBe('success');
  });
});
