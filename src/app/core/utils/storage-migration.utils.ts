import { UI_MESSAGES } from '../constants/ui-messages';
import { Asset } from '../models/asset.model';
import {
  DEFAULT_PORTFOLIO_SETTINGS,
  DEFAULT_SEED_ASSETS,
  PortfolioSettings,
} from '../models/portfolio.model';
import {
  MAX_ASSETS_COUNT,
  MAX_STORAGE_RAW_BYTES,
  getUtf8ByteLength,
  isPlainObject,
  parseAssetRecord,
  parseStoredAssets,
  parseStoredSettings,
  validatePortfolioSettingsDraft,
} from './storage-validation.utils';

export const CURRENT_STORAGE_VERSION = 2;
export const PORTFOLIO_STORAGE_KEY = 'dipwise_portfolio_v2';
export const PREVIOUS_PORTFOLIO_STORAGE_KEYS: ReadonlyArray<{ version: number; key: string }> = [
  { version: 1, key: 'dipwise_portfolio_v1' },
];
export const LEGACY_ASSETS_STORAGE_KEY = 'dipwise_assets';
export const LEGACY_SETTINGS_STORAGE_KEY = 'dipwise_portfolio_settings';
export const LAST_SYNC_STORAGE_KEY = 'dipwise_last_sync_v1';
export const LEGACY_LAST_SYNC_STORAGE_KEY = 'dipwise_last_sync';

const LEGACY_STATUS_MESSAGES = new Set(['Ready for market sync', 'Ready']);

export interface PersistedPortfolioState {
  schemaVersion: number;
  assets: Asset[];
  settings: PortfolioSettings;
}

export interface LoadedPortfolioState {
  assets: Asset[];
  settings: PortfolioSettings;
  migrated: boolean;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function createDefaultState(migrated = false): LoadedPortfolioState {
  return {
    assets: structuredClone(DEFAULT_SEED_ASSETS),
    settings: structuredClone(DEFAULT_PORTFOLIO_SETTINGS),
    migrated,
  };
}

function migrateV0ToV1(envelope: Record<string, unknown>): Record<string, unknown> {
  return {
    schemaVersion: 1,
    assets: envelope['assets'],
    settings: envelope['settings'],
  };
}

function migrateV1ToV2(envelope: Record<string, unknown>): Record<string, unknown> {
  const rawAssets = envelope['assets'];
  const nextAssets = Array.isArray(rawAssets)
    ? rawAssets.map((item) => {
        if (!isPlainObject(item)) {
          return item;
        }
        const cleaned: Record<string, unknown> = { ...item };
        delete cleaned['dynamicMultiplier'];
        if (
          typeof cleaned['statusMessage'] === 'string' &&
          LEGACY_STATUS_MESSAGES.has(cleaned['statusMessage'].trim())
        ) {
          cleaned['statusMessage'] = UI_MESSAGES.status.readyForSync;
        }
        return cleaned;
      })
    : rawAssets;

  return {
    schemaVersion: 2,
    assets: nextAssets,
    settings: envelope['settings'],
  };
}

export function migratePortfolioEnvelope(raw: unknown): PersistedPortfolioState | null {
  if (!isPlainObject(raw)) {
    return null;
  }

  const rawVersion = raw['schemaVersion'];
  if (
    typeof rawVersion !== 'number' ||
    !Number.isInteger(rawVersion) ||
    rawVersion < 0 ||
    rawVersion > CURRENT_STORAGE_VERSION
  ) {
    return null;
  }

  let current: Record<string, unknown> = { ...raw };
  let version = rawVersion;

  while (version < CURRENT_STORAGE_VERSION) {
    if (version === 0) {
      current = migrateV0ToV1(current);
      version = 1;
    } else if (version === 1) {
      current = migrateV1ToV2(current);
      version = 2;
    } else {
      return null;
    }
  }

  const rawAssets = current['assets'];
  if (!Array.isArray(rawAssets) || rawAssets.length > MAX_ASSETS_COUNT) {
    return null;
  }

  const assets: Asset[] = [];
  const seenIds = new Set<string>();
  for (const item of rawAssets) {
    const asset = parseAssetRecord(item);
    if (!asset || seenIds.has(asset.id)) {
      return null;
    }
    seenIds.add(asset.id);
    assets.push(asset);
  }

  const validatedSettings = validatePortfolioSettingsDraft(current['settings'], {
    allowPartialApiSettings: true,
  });
  if (!validatedSettings.valid) {
    return null;
  }

  return {
    schemaVersion: CURRENT_STORAGE_VERSION,
    assets,
    settings: validatedSettings.settings,
  };
}

export function serializePortfolioForStorage(assets: Asset[], settings: PortfolioSettings): string {
  const payload: PersistedPortfolioState = {
    schemaVersion: CURRENT_STORAGE_VERSION,
    assets,
    settings,
  };
  return JSON.stringify(payload);
}

function trySafeWrite(storage: StorageLike, key: string, value: string): void {
  try {
    storage.setItem(key, value);
  } catch {
    // Storage quota exceeded or unavailable
  }
}

function trySafeRemove(storage: StorageLike, key: string): void {
  try {
    storage.removeItem(key);
  } catch {
    // Storage access unavailable
  }
}

export function loadPortfolioFromStorage(storage: StorageLike): LoadedPortfolioState {
  try {
    const currentRaw = storage.getItem(PORTFOLIO_STORAGE_KEY);
    if (currentRaw !== null) {
      if (getUtf8ByteLength(currentRaw) > MAX_STORAGE_RAW_BYTES) {
        return createDefaultState(false);
      }
      const parsed: unknown = JSON.parse(currentRaw);
      const rawVersion = isPlainObject(parsed) ? parsed['schemaVersion'] : undefined;
      const migratedState = migratePortfolioEnvelope(parsed);
      if (!migratedState) {
        return createDefaultState(false);
      }
      const wasMigrated = rawVersion !== CURRENT_STORAGE_VERSION;
      if (wasMigrated) {
        trySafeWrite(
          storage,
          PORTFOLIO_STORAGE_KEY,
          serializePortfolioForStorage(migratedState.assets, migratedState.settings),
        );
      }
      return {
        assets: migratedState.assets,
        settings: migratedState.settings,
        migrated: wasMigrated,
      };
    }

    for (const previous of PREVIOUS_PORTFOLIO_STORAGE_KEYS) {
      const prevRaw = storage.getItem(previous.key);
      if (prevRaw === null) {
        continue;
      }
      if (getUtf8ByteLength(prevRaw) > MAX_STORAGE_RAW_BYTES) {
        return createDefaultState(false);
      }
      const parsed: unknown = JSON.parse(prevRaw);
      const envelope =
        isPlainObject(parsed) && parsed['schemaVersion'] === undefined
          ? { ...parsed, schemaVersion: previous.version }
          : parsed;
      const migratedState = migratePortfolioEnvelope(envelope);
      if (!migratedState) {
        return createDefaultState(false);
      }
      trySafeWrite(
        storage,
        PORTFOLIO_STORAGE_KEY,
        serializePortfolioForStorage(migratedState.assets, migratedState.settings),
      );
      trySafeRemove(storage, previous.key);
      return {
        assets: migratedState.assets,
        settings: migratedState.settings,
        migrated: true,
      };
    }

    const legacyAssetsRaw = storage.getItem(LEGACY_ASSETS_STORAGE_KEY);
    const legacySettingsRaw = storage.getItem(LEGACY_SETTINGS_STORAGE_KEY);

    if (legacyAssetsRaw === null && legacySettingsRaw === null) {
      return createDefaultState(false);
    }

    const assets =
      legacyAssetsRaw !== null
        ? (parseStoredAssets(legacyAssetsRaw) ?? structuredClone(DEFAULT_SEED_ASSETS))
        : structuredClone(DEFAULT_SEED_ASSETS);
    const settings =
      legacySettingsRaw !== null
        ? (parseStoredSettings(legacySettingsRaw) ?? structuredClone(DEFAULT_PORTFOLIO_SETTINGS))
        : structuredClone(DEFAULT_PORTFOLIO_SETTINGS);

    const migratedState = migratePortfolioEnvelope({
      schemaVersion: 0,
      assets,
      settings,
    });
    if (!migratedState) {
      return createDefaultState(false);
    }

    trySafeWrite(
      storage,
      PORTFOLIO_STORAGE_KEY,
      serializePortfolioForStorage(migratedState.assets, migratedState.settings),
    );
    trySafeRemove(storage, LEGACY_ASSETS_STORAGE_KEY);
    trySafeRemove(storage, LEGACY_SETTINGS_STORAGE_KEY);

    return {
      assets: migratedState.assets,
      settings: migratedState.settings,
      migrated: true,
    };
  } catch {
    return createDefaultState(false);
  }
}

export function loadLastSyncFromStorage(storage: StorageLike): string | null {
  try {
    const current = storage.getItem(LAST_SYNC_STORAGE_KEY);
    if (isValidIsoTimestamp(current)) {
      return current;
    }

    const legacy = storage.getItem(LEGACY_LAST_SYNC_STORAGE_KEY);
    if (isValidIsoTimestamp(legacy)) {
      trySafeWrite(storage, LAST_SYNC_STORAGE_KEY, legacy);
      trySafeRemove(storage, LEGACY_LAST_SYNC_STORAGE_KEY);
      return legacy;
    }
  } catch {
    // Storage access unavailable
  }
  return null;
}

export function persistLastSyncToStorage(storage: StorageLike, timestampIso: string): void {
  trySafeWrite(storage, LAST_SYNC_STORAGE_KEY, timestampIso);
}

function isValidIsoTimestamp(value: string | null): value is string {
  return typeof value === 'string' && value.length <= 64 && !Number.isNaN(Date.parse(value));
}
