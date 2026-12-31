import { Injectable, signal, effect } from '@angular/core';
import { Asset } from '../models/asset.model';
import {
  PortfolioSettings,
  DEFAULT_PORTFOLIO_SETTINGS,
  DEFAULT_SEED_ASSETS,
} from '../models/portfolio.model';
import { QuoteFetchResult } from '../models/quote.model';
import { resolveAthPrice } from '../utils/market-quote.utils';
import {
  CURRENT_BACKUP_VERSION,
  parseBackupJson,
  parseStoredAssets,
  parseStoredSettings,
} from '../utils/storage-validation.utils';

const ASSETS_STORAGE_KEY = 'dipwise_assets';
const SETTINGS_STORAGE_KEY = 'dipwise_portfolio_settings';

export interface BackupData {
  version: number;
  exportedAt: string;
  settings: PortfolioSettings;
  assets: Asset[];
}

export interface BackupExportOptions {
  includeApiKey?: boolean;
}

@Injectable({
  providedIn: 'root',
})
export class StorageService {
  readonly assets = signal<Asset[]>(this.loadAssetsFromStorage());
  readonly settings = signal<PortfolioSettings>(this.loadSettingsFromStorage());

  constructor() {
    effect(() => {
      const currentAssets = this.assets();
      this.persistAssets(currentAssets);
    });

    effect(() => {
      const currentSettings = this.settings();
      this.persistSettings(currentSettings);
    });
  }

  private loadAssetsFromStorage(): Asset[] {
    try {
      const raw = localStorage.getItem(ASSETS_STORAGE_KEY);
      if (raw !== null) {
        const parsed = parseStoredAssets(raw);
        if (parsed !== null) {
          return parsed;
        }
      }
    } catch {
      // LocalStorage access failed or invalid JSON
    }
    return structuredClone(DEFAULT_SEED_ASSETS);
  }

  private loadSettingsFromStorage(): PortfolioSettings {
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw !== null) {
        const parsed = parseStoredSettings(raw);
        if (parsed !== null) {
          return parsed;
        }
      }
    } catch {
      // LocalStorage access failed or invalid JSON
    }
    return structuredClone(DEFAULT_PORTFOLIO_SETTINGS);
  }

  private persistAssets(assets: Asset[]): void {
    try {
      localStorage.setItem(ASSETS_STORAGE_KEY, JSON.stringify(assets));
    } catch {
      // Storage quota exceeded or disabled
    }
  }

  private persistSettings(settings: PortfolioSettings): void {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Storage quota exceeded or disabled
    }
  }

  saveAsset(asset: Asset): void {
    this.assets.update((current) => {
      const index = current.findIndex((a) => a.id === asset.id);
      if (index >= 0) {
        const updated = [...current];
        const previous = current[index];
        const tickerChanged =
          previous.ticker.trim().toUpperCase() !== asset.ticker.trim().toUpperCase();
        updated[index] = tickerChanged
          ? {
              ...previous,
              ...asset,
              currency: asset.currency,
              lastUpdated: asset.lastUpdated,
            }
          : { ...previous, ...asset };
        return updated;
      }
      return [...current, asset];
    });
  }

  deleteAsset(id: string): void {
    this.assets.update((current) => current.filter((a) => a.id !== id));
  }

  updateInlinePrices(id: string, currentPrice: number, athPrice: number): void {
    this.assets.update((current) => {
      const index = current.findIndex((a) => a.id === id);
      if (index < 0) {
        return current;
      }
      const updated = [...current];
      updated[index] = { ...current[index], currentPrice, athPrice };
      return updated;
    });
  }

  updateAssetStatus(
    id: string,
    status: Asset['status'],
    statusMessage?: string,
    lastUpdated?: string,
  ): void {
    this.assets.update((current) => {
      const index = current.findIndex((a) => a.id === id);
      if (index < 0) {
        return current;
      }
      const asset = current[index];
      const updated = [...current];
      updated[index] = {
        ...asset,
        status,
        statusMessage: statusMessage ?? asset.statusMessage,
        lastUpdated: lastUpdated ?? asset.lastUpdated,
      };
      return updated;
    });
  }

  applyAssetQuoteResult(
    id: string,
    expectedTicker: string,
    result: QuoteFetchResult,
    timestampIso: string,
  ): boolean {
    let applied = false;
    this.assets.update((current) => {
      const index = current.findIndex((a) => a.id === id);
      if (index < 0) {
        return current;
      }

      const asset = current[index];
      const currentTicker = asset.ticker.trim().toUpperCase();
      const normalizedExpected = expectedTicker.trim().toUpperCase();

      // Ignore stale quote responses if the user edited the ticker while fetching
      if (currentTicker !== '' && normalizedExpected !== '' && currentTicker !== normalizedExpected) {
        return current;
      }

      applied = true;
      const updated = [...current];

      if (result.success && result.price !== undefined) {
        const resolvedFromEmpty = currentTicker === '' && Boolean(result.ticker.trim());
        const nextTicker = currentTicker ? asset.ticker : result.ticker.trim().toUpperCase();
        const nextName = asset.name.trim() ? asset.name : (result.name ?? asset.name);
        const nextAth = resolveAthPrice({
          previousAth: resolvedFromEmpty ? 0 : asset.athPrice,
          fetchedPrice: result.price,
          fetchedAth: result.ath,
          athSource: result.athSource,
        });
        const nextCurrency = result.currency ?? (resolvedFromEmpty ? undefined : asset.currency);
        const athNote = result.athSource === 'none' ? ' (ATH manual conservado)' : '';

        updated[index] = {
          ...asset,
          ticker: nextTicker,
          name: nextName,
          currentPrice: result.price,
          athPrice: nextAth,
          currency: nextCurrency,
          status: 'success',
          statusMessage: `Updated at ${new Date(timestampIso).toLocaleTimeString()}${athNote}`,
          lastUpdated: timestampIso,
        };
      } else {
        updated[index] = {
          ...asset,
          status: 'error',
          statusMessage: result.error || 'Failed to fetch quote. Manual entry available.',
          lastUpdated: timestampIso,
        };
      }

      return updated;
    });
    return applied;
  }

  updateSettings(newSettings: Partial<PortfolioSettings>): void {
    this.settings.update((current) => ({
      ...current,
      ...newSettings,
      apiSettings: {
        ...current.apiSettings,
        ...(newSettings.apiSettings || {}),
      },
    }));
  }

  buildBackupData(options?: BackupExportOptions): BackupData {
    const clonedSettings = structuredClone(this.settings());
    if (!options?.includeApiKey) {
      clonedSettings.apiSettings.apiKey = '';
    }

    return {
      version: CURRENT_BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      settings: clonedSettings,
      assets: structuredClone(this.assets()),
    };
  }

  exportBackup(options?: BackupExportOptions): BackupData {
    const backup = this.buildBackupData(options);

    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `dipwise-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);

    return backup;
  }

  importBackup(jsonString: string): { success: boolean; message: string } {
    const parsed = parseBackupJson(jsonString);
    if (!parsed.valid) {
      return {
        success: false,
        message: parsed.message,
      };
    }

    this.settings.set(parsed.data.settings);
    this.assets.set(parsed.data.assets);

    return {
      success: true,
      message: `Se han restaurado ${parsed.data.assets.length} activos y la configuración de la cartera.`,
    };
  }

  resetToDefaults(): void {
    this.assets.set(structuredClone(DEFAULT_SEED_ASSETS));
    this.settings.set(structuredClone(DEFAULT_PORTFOLIO_SETTINGS));
  }
}
