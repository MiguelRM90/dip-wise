import { TestBed } from '@angular/core/testing';
import { DEFAULT_PORTFOLIO_SETTINGS, DEFAULT_SEED_ASSETS } from '../models/portfolio.model';
import {
  CURRENT_BACKUP_VERSION,
  MAX_ASSETS_COUNT,
  MAX_BACKUP_BYTES,
} from '../utils/storage-validation.utils';
import { BackupService } from './backup.service';
import { PortfolioStore } from './portfolio.store';

describe('BackupService', () => {
  let store: PortfolioStore;
  let service: BackupService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    store = TestBed.inject(PortfolioStore);
    service = TestBed.inject(BackupService);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('should exclude API key from backup data by default without mutating live settings', () => {
    store.updateSettings({
      apiSettings: {
        ...store.settings().apiSettings,
        provider: 'fmp',
        apiKey: 'top-secret-key',
      },
    });

    const defaultBackup = service.buildBackupData();
    expect(defaultBackup.version).toBe(CURRENT_BACKUP_VERSION);
    expect(defaultBackup.settings.apiSettings.apiKey).toBe('');
    expect(store.settings().apiSettings.apiKey).toBe('top-secret-key');

    const optInBackup = service.buildBackupData({ includeApiKey: true });
    expect(optInBackup.settings.apiSettings.apiKey).toBe('top-secret-key');
  });

  it('should create a JSON download and always revoke the object URL', () => {
    const createObjectUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
    const revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    service.exportBackup();

    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:mock-url');

    createObjectUrlSpy.mockRestore();
    revokeObjectUrlSpy.mockRestore();
    clickSpy.mockRestore();
  });

  it('should reject invalid, oversized, and unsupported-version backups without mutating store', () => {
    const originalAssets = structuredClone(store.assets());
    const originalSettings = structuredClone(store.settings());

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
          apiSettings: {
            ...DEFAULT_PORTFOLIO_SETTINGS.apiSettings,
            corsProxyUrl: 'http://insecure.example.com?url=',
          },
        },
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
      expect(store.assets()).toEqual(originalAssets);
      expect(store.settings()).toEqual(originalSettings);
    }
  });

  it('should import a valid v1 backup, strip unknown/legacy fields, and normalize loading status', () => {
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
          dynamicMultiplier: 3,
          status: 'loading',
          injectedField: 'drop-me',
        },
      ],
    };

    const res = service.importBackup(JSON.stringify(backup));
    expect(res.success).toBe(true);
    expect(store.settings().totalBudget).toBe(1200);
    expect('extraIgnored' in (store.settings() as unknown as Record<string, unknown>)).toBe(false);
    expect(store.assets().length).toBe(1);
    expect(store.assets()[0].status).toBe('idle');
    expect('dynamicMultiplier' in (store.assets()[0] as unknown as Record<string, unknown>)).toBe(false);
    expect('injectedField' in (store.assets()[0] as unknown as Record<string, unknown>)).toBe(false);
  });
});
