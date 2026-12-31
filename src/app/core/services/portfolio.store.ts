import { Injectable, effect, signal } from '@angular/core';
import { UI_MESSAGES } from '../constants/ui-messages';
import { Asset } from '../models/asset.model';
import {
  DEFAULT_PORTFOLIO_SETTINGS,
  DEFAULT_SEED_ASSETS,
  PortfolioSettings,
} from '../models/portfolio.model';
import { QuoteFetchResult } from '../models/quote.model';
import { resolveAthPrice } from '../utils/market-quote.utils';
import {
  PORTFOLIO_STORAGE_KEY,
  loadPortfolioFromStorage,
  serializePortfolioForStorage,
} from '../utils/storage-migration.utils';

@Injectable({
  providedIn: 'root',
})
export class PortfolioStore {
  readonly assets = signal<Asset[]>([]);
  readonly settings = signal<PortfolioSettings>(structuredClone(DEFAULT_PORTFOLIO_SETTINGS));

  constructor() {
    const initial = loadPortfolioFromStorage(localStorage);
    this.assets.set(initial.assets);
    this.settings.set(initial.settings);

    effect(() => {
      this.persistPortfolio(this.assets(), this.settings());
    });
  }

  private persistPortfolio(assets: Asset[], settings: PortfolioSettings): void {
    try {
      localStorage.setItem(PORTFOLIO_STORAGE_KEY, serializePortfolioForStorage(assets, settings));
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
        const athNote =
          result.athSource === 'none' ? UI_MESSAGES.status.manualAthPreservedSuffix : '';

        updated[index] = {
          ...asset,
          ticker: nextTicker,
          name: nextName,
          currentPrice: result.price,
          athPrice: nextAth,
          currency: nextCurrency,
          status: 'success',
          statusMessage: UI_MESSAGES.status.updatedAt(
            new Date(timestampIso).toLocaleTimeString('es-ES'),
            athNote,
          ),
          lastUpdated: timestampIso,
        };
      } else {
        updated[index] = {
          ...asset,
          status: 'error',
          statusMessage: result.error || UI_MESSAGES.quotes.fetchFailedManualFallback,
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

  replacePortfolio(assets: Asset[], settings: PortfolioSettings): void {
    this.settings.set(structuredClone(settings));
    this.assets.set(structuredClone(assets));
  }

  resetToDefaults(): void {
    this.assets.set(structuredClone(DEFAULT_SEED_ASSETS));
    this.settings.set(structuredClone(DEFAULT_PORTFOLIO_SETTINGS));
  }
}
