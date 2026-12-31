import { TestBed } from '@angular/core/testing';
import { Asset } from '../models/asset.model';
import { DEFAULT_PORTFOLIO_SETTINGS, DEFAULT_SEED_ASSETS } from '../models/portfolio.model';
import { CURRENT_BACKUP_VERSION, MAX_ASSETS_COUNT, MAX_BACKUP_BYTES } from '../utils/storage-validation.utils';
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

  describe('backup export/import security (S1, S3)', () => {
    it('should exclude API key from backup data by default without mutating live settings', () => {
      const service = TestBed.inject(StorageService);
      service.updateSettings({
        apiSettings: {
          ...service.settings().apiSettings,
          provider: 'fmp',
          apiKey: 'top-secret-key',
        },
      });

      const defaultBackup = service.buildBackupData();
      expect(defaultBackup.version).toBe(CURRENT_BACKUP_VERSION);
      expect(defaultBackup.settings.apiSettings.apiKey).toBe('');
      expect(service.settings().apiSettings.apiKey).toBe('top-secret-key');

      const optInBackup = service.buildBackupData({ includeApiKey: true });
      expect(optInBackup.settings.apiSettings.apiKey).toBe('top-secret-key');
    });

    it('should reject oversized, malformed, unversioned, and unsupported-version backups without mutating state', () => {
      const service = TestBed.inject(StorageService);
      const originalAssets = structuredClone(service.assets());
      const originalSettings = structuredClone(service.settings());

      const validPayload = {
        version: CURRENT_BACKUP_VERSION,
        exportedAt: new Date().toISOString(),
        settings: DEFAULT_PORTFOLIO_SETTINGS,
        assets: DEFAULT_SEED_ASSETS,
      };

      const invalidPayloads: string[] = [
        'not json',
        ' '.repeat(MAX_BACKUP_BYTES + 10),
        JSON.stringify({ ...validPayload, version: undefined }),
        JSON.stringify({ ...validPayload, version: CURRENT_BACKUP_VERSION + 1 }),
        JSON.stringify({
          ...validPayload,
          settings: { ...DEFAULT_PORTFOLIO_SETTINGS, totalBudget: '600' },
        }),
        JSON.stringify({
          ...validPayload,
          settings: {
            ...DEFAULT_PORTFOLIO_SETTINGS,
            equityPercentage: 80,
            safeHavenPercentage: 10,
          },
        }),
        JSON.stringify({
          ...validPayload,
          settings: { ...DEFAULT_PORTFOLIO_SETTINGS, roundingMode: 'bankers' },
        }),
        JSON.stringify({
          ...validPayload,
          settings: {
            ...DEFAULT_PORTFOLIO_SETTINGS,
            apiSettings: {
              ...DEFAULT_PORTFOLIO_SETTINGS.apiSettings,
              corsProxyUrl: 'http://insecure.example.com?url=',
            },
          },
        }),
        JSON.stringify({
          ...validPayload,
          assets: [{ ...DEFAULT_SEED_ASSETS[0], currentPrice: '100' }],
        }),
        JSON.stringify({
          ...validPayload,
          assets: [{ ...DEFAULT_SEED_ASSETS[0], category: 'crypto' }],
        }),
        JSON.stringify({
          ...validPayload,
          assets: [DEFAULT_SEED_ASSETS[0], DEFAULT_SEED_ASSETS[0]],
        }),
        JSON.stringify({
          ...validPayload,
          assets: Array.from({ length: MAX_ASSETS_COUNT + 1 }, (_, i) => ({
            ...DEFAULT_SEED_ASSETS[0],
            id: `asset-${i}`,
          })),
        }),
      ];

      for (const payload of invalidPayloads) {
        const res = service.importBackup(payload);
        expect(res.success).toBe(false);
        expect(service.assets()).toEqual(originalAssets);
        expect(service.settings()).toEqual(originalSettings);
      }
    });

    it('should import a valid v1 backup, strip unknown fields, and normalize loading status', () => {
      const service = TestBed.inject(StorageService);
      const backup = {
        version: CURRENT_BACKUP_VERSION,
        exportedAt: '2026-12-30T10:00:00.000Z',
        settings: {
          ...DEFAULT_PORTFOLIO_SETTINGS,
          totalBudget: 1200,
          extraIgnored: 'nope',
        },
        assets: [
          {
            ...DEFAULT_SEED_ASSETS[0],
            status: 'loading',
            injectedField: 'drop-me',
          },
        ],
      };

      const res = service.importBackup(JSON.stringify(backup));
      expect(res.success).toBe(true);
      expect(service.settings().totalBudget).toBe(1200);
      expect('extraIgnored' in (service.settings() as unknown as Record<string, unknown>)).toBe(false);
      expect(service.assets().length).toBe(1);
      expect(service.assets()[0].status).toBe('idle');
      expect('injectedField' in (service.assets()[0] as unknown as Record<string, unknown>)).toBe(false);
    });

    it('should fall back to defaults when localStorage contains invalid, oversized, or wrong-version payloads', () => {
      localStorage.setItem(
        'dipwise_assets',
        JSON.stringify([{ ...DEFAULT_SEED_ASSETS[0], currentPrice: 'bad' }]),
      );
      localStorage.setItem(
        'dipwise_portfolio_settings',
        JSON.stringify({ ...DEFAULT_PORTFOLIO_SETTINGS, version: 99 }),
      );

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      const reloaded = TestBed.inject(StorageService);

      expect(reloaded.assets()).toEqual(DEFAULT_SEED_ASSETS);
      expect(reloaded.settings()).toEqual(DEFAULT_PORTFOLIO_SETTINGS);

      localStorage.setItem('dipwise_assets', 'x'.repeat(MAX_BACKUP_BYTES + 1));
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      const reloadedOversized = TestBed.inject(StorageService);
      expect(reloadedOversized.assets()).toEqual(DEFAULT_SEED_ASSETS);
    });
  });
});
