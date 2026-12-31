import { UI_MESSAGES } from '../constants/ui-messages';
import { DEFAULT_PORTFOLIO_SETTINGS, DEFAULT_SEED_ASSETS } from '../models/portfolio.model';
import {
  CURRENT_STORAGE_VERSION,
  LAST_SYNC_STORAGE_KEY,
  LEGACY_ASSETS_STORAGE_KEY,
  LEGACY_LAST_SYNC_STORAGE_KEY,
  LEGACY_SETTINGS_STORAGE_KEY,
  PORTFOLIO_STORAGE_KEY,
  PREVIOUS_PORTFOLIO_STORAGE_KEYS,
  loadLastSyncFromStorage,
  loadPortfolioFromStorage,
  migratePortfolioEnvelope,
  serializePortfolioForStorage,
} from './storage-migration.utils';
import { MAX_STORAGE_RAW_BYTES } from './storage-validation.utils';

describe('storage-migration.utils (A7)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('should return seed defaults when localStorage is completely empty', () => {
    const result = loadPortfolioFromStorage(localStorage);
    expect(result.migrated).toBe(false);
    expect(result.assets).toEqual(DEFAULT_SEED_ASSETS);
    expect(result.settings).toEqual(DEFAULT_PORTFOLIO_SETTINGS);
  });

  it('should migrate legacy v0 keys into versioned v2 envelope and preserve empty asset list', () => {
    localStorage.setItem(LEGACY_ASSETS_STORAGE_KEY, '[]');
    localStorage.setItem(
      LEGACY_SETTINGS_STORAGE_KEY,
      JSON.stringify({ ...DEFAULT_PORTFOLIO_SETTINGS, totalBudget: 850 }),
    );

    const result = loadPortfolioFromStorage(localStorage);
    expect(result.migrated).toBe(true);
    expect(result.assets).toEqual([]);
    expect(result.settings.totalBudget).toBe(850);

    expect(localStorage.getItem(LEGACY_ASSETS_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(LEGACY_SETTINGS_STORAGE_KEY)).toBeNull();

    const persistedRaw = localStorage.getItem(PORTFOLIO_STORAGE_KEY);
    expect(persistedRaw).not.toBeNull();
    const persisted = JSON.parse(persistedRaw!) as {
      schemaVersion: number;
      assets: unknown[];
      settings: { totalBudget: number };
    };
    expect(persisted.schemaVersion).toBe(CURRENT_STORAGE_VERSION);
    expect(persisted.assets).toEqual([]);
    expect(persisted.settings.totalBudget).toBe(850);
  });

  it('should migrate v1 envelope stripping dynamicMultiplier and translating legacy status messages', () => {
    const v1Key = PREVIOUS_PORTFOLIO_STORAGE_KEYS[0].key;
    localStorage.setItem(
      v1Key,
      JSON.stringify({
        schemaVersion: 1,
        assets: [
          {
            ...DEFAULT_SEED_ASSETS[0],
            dynamicMultiplier: 2,
            statusMessage: 'Ready for market sync',
          },
          {
            ...DEFAULT_SEED_ASSETS[1],
            statusMessage: 'Ready',
          },
        ],
        settings: DEFAULT_PORTFOLIO_SETTINGS,
      }),
    );

    const result = loadPortfolioFromStorage(localStorage);
    expect(result.migrated).toBe(true);
    expect(localStorage.getItem(v1Key)).toBeNull();
    expect(result.assets.length).toBe(2);
    expect('dynamicMultiplier' in (result.assets[0] as unknown as Record<string, unknown>)).toBe(false);
    expect(result.assets[0].statusMessage).toBe(UI_MESSAGES.status.readyForSync);
    expect(result.assets[1].statusMessage).toBe(UI_MESSAGES.status.readyForSync);
  });

  it('should load current v2 envelope without migrating', () => {
    localStorage.setItem(
      PORTFOLIO_STORAGE_KEY,
      serializePortfolioForStorage(DEFAULT_SEED_ASSETS, {
        ...DEFAULT_PORTFOLIO_SETTINGS,
        totalBudget: 1500,
      }),
    );

    const result = loadPortfolioFromStorage(localStorage);
    expect(result.migrated).toBe(false);
    expect(result.settings.totalBudget).toBe(1500);
    expect(result.assets).toEqual(DEFAULT_SEED_ASSETS);
  });

  it('should fall back to defaults for corrupt, oversized, or future-version payloads', () => {
    expect(migratePortfolioEnvelope({ schemaVersion: 99, assets: [], settings: DEFAULT_PORTFOLIO_SETTINGS })).toBeNull();
    expect(migratePortfolioEnvelope({ schemaVersion: -1, assets: [], settings: DEFAULT_PORTFOLIO_SETTINGS })).toBeNull();

    localStorage.setItem(PORTFOLIO_STORAGE_KEY, '{not-json');
    expect(loadPortfolioFromStorage(localStorage).assets).toEqual(DEFAULT_SEED_ASSETS);

    localStorage.setItem(PORTFOLIO_STORAGE_KEY, 'x'.repeat(MAX_STORAGE_RAW_BYTES + 1));
    expect(loadPortfolioFromStorage(localStorage).assets).toEqual(DEFAULT_SEED_ASSETS);

    localStorage.setItem(
      PORTFOLIO_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 99,
        assets: [],
        settings: DEFAULT_PORTFOLIO_SETTINGS,
      }),
    );
    expect(loadPortfolioFromStorage(localStorage).assets).toEqual(DEFAULT_SEED_ASSETS);
  });

  it('should migrate legacy last sync timestamp key to versioned key', () => {
    const iso = '2026-12-31T09:00:00.000Z';
    localStorage.setItem(LEGACY_LAST_SYNC_STORAGE_KEY, iso);

    expect(loadLastSyncFromStorage(localStorage)).toBe(iso);
    expect(localStorage.getItem(LEGACY_LAST_SYNC_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(LAST_SYNC_STORAGE_KEY)).toBe(iso);
  });
});
