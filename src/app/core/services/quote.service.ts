import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { UI_MESSAGES } from '../constants/ui-messages';
import { Asset } from '../models/asset.model';
import { QuoteProviderType } from '../models/portfolio.model';
import {
  QuoteFetchResult,
  ResolvedSymbolResult,
  YahooSearchQuote,
  YahooSearchResponse,
} from '../models/quote.model';
import { QUOTE_PROVIDERS, QuoteProvider } from '../providers/quote-provider.model';
import { buildYahooSearchUrl } from '../providers/quote-url-builder';
import { sanitizeProviderText, settleWithConcurrency } from '../utils/market-quote.utils';
import {
  loadLastSyncFromStorage,
  persistLastSyncToStorage,
} from '../utils/storage-migration.utils';
import { PortfolioStore } from './portfolio.store';

interface AssetQuoteSnapshot {
  id: string;
  isin: string;
  ticker: string;
}

@Injectable({
  providedIn: 'root',
})
export class QuoteService {
  static readonly MAX_CONCURRENCY = 3;

  private readonly http = inject(HttpClient);
  private readonly store = inject(PortfolioStore);
  private readonly providerMap: ReadonlyMap<QuoteProviderType, QuoteProvider>;

  readonly isUpdating = signal<boolean>(false);
  readonly lastSyncTimestamp = signal<string | null>(loadLastSyncFromStorage(localStorage));

  constructor() {
    const providers = inject(QUOTE_PROVIDERS);
    this.providerMap = new Map(providers.map((provider) => [provider.type, provider]));
  }

  /**
   * Refreshes market quotes for all assets in the portfolio with bounded concurrency.
   */
  async updateAllQuotes(): Promise<{ successCount: number; failureCount: number }> {
    const snapshots: AssetQuoteSnapshot[] = this.store.assets().map((asset) => ({
      id: asset.id,
      isin: asset.isin,
      ticker: asset.ticker,
    }));

    if (snapshots.length === 0 || this.isUpdating()) {
      return { successCount: 0, failureCount: 0 };
    }

    this.isUpdating.set(true);
    let successCount = 0;
    let failureCount = 0;

    try {
      for (const snap of snapshots) {
        this.store.updateAssetStatus(snap.id, 'loading', UI_MESSAGES.status.fetchingQuote);
      }

      const results = await settleWithConcurrency(
        snapshots,
        QuoteService.MAX_CONCURRENCY,
        (snap) => this.resolveAndFetchSnapshot(snap),
      );

      const nowIso = new Date().toISOString();

      results.forEach((res, index) => {
        const snap = snapshots[index];
        const outcome: QuoteFetchResult =
          res.status === 'fulfilled'
            ? res.value
            : {
                isin: snap.isin,
                ticker: snap.ticker,
                success: false,
                error: UI_MESSAGES.quotes.networkError,
              };

        if (outcome.success && outcome.price !== undefined) {
          successCount++;
        } else {
          failureCount++;
        }

        this.store.applyAssetQuoteResult(snap.id, snap.ticker, outcome, nowIso);
      });

      this.lastSyncTimestamp.set(nowIso);
      persistLastSyncToStorage(localStorage, nowIso);

      return { successCount, failureCount };
    } finally {
      this.isUpdating.set(false);
    }
  }

  /**
   * Updates quote for a single asset in the store without mutating the input object.
   */
  async updateSingleAssetQuote(asset: Asset): Promise<QuoteFetchResult> {
    const snapshot: AssetQuoteSnapshot = {
      id: asset.id,
      isin: asset.isin,
      ticker: asset.ticker,
    };

    this.store.updateAssetStatus(snapshot.id, 'loading', UI_MESSAGES.status.fetchingQuote);
    const result = await this.resolveAndFetchSnapshot(snapshot);
    const nowIso = new Date().toISOString();

    this.store.applyAssetQuoteResult(snapshot.id, snapshot.ticker, result, nowIso);
    return result;
  }

  /**
   * Pure, side-effect-free quote fetch for previews and asset modal lookups.
   */
  async fetchQuote(ticker: string, isin = ''): Promise<QuoteFetchResult> {
    const cleanTicker = ticker.trim();
    const cleanIsin = isin.trim();

    if (!cleanTicker) {
      return {
        isin: cleanIsin,
        ticker: cleanTicker,
        success: false,
        error: UI_MESSAGES.quotes.tickerRequired,
      };
    }

    const apiSettings = this.store.settings().apiSettings;
    const strategy =
      this.providerMap.get(apiSettings.provider) ?? this.providerMap.get('yahoo_cors');

    if (!strategy) {
      return {
        isin: cleanIsin,
        ticker: cleanTicker,
        success: false,
        error: UI_MESSAGES.quotes.requestFailed,
      };
    }

    try {
      return await strategy.fetchQuote({
        ticker: cleanTicker,
        isin: cleanIsin,
        apiSettings,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : UI_MESSAGES.quotes.requestFailed;
      return {
        isin: cleanIsin,
        ticker: cleanTicker,
        success: false,
        error: msg,
      };
    }
  }

  /**
   * Searches Yahoo Finance for symbols matching an ISIN or search query.
   */
  async searchYahooSymbols(query: string): Promise<YahooSearchQuote[]> {
    const cleanQuery = query.trim();
    if (!cleanQuery) return [];

    const corsProxyUrl = this.store.settings().apiSettings.corsProxyUrl;

    try {
      const requestUrl = buildYahooSearchUrl(cleanQuery, { corsProxyUrl });
      const response = await firstValueFrom(
        this.http.get<YahooSearchResponse>(requestUrl).pipe(timeout(10000)),
      );

      if (!response || typeof response !== 'object' || !Array.isArray(response.quotes)) {
        return [];
      }

      return response.quotes
        .filter(
          (q): q is YahooSearchQuote =>
            q !== null &&
            typeof q === 'object' &&
            typeof q.symbol === 'string' &&
            q.symbol.trim().length > 0 &&
            q.symbol.trim().length <= 32,
        )
        .map((q) => ({
          symbol: q.symbol.trim(),
          shortname: sanitizeProviderText(q.shortname),
          longname: sanitizeProviderText(q.longname),
          exchange: sanitizeProviderText(q.exchange, 32),
          exchDisp: sanitizeProviderText(q.exchDisp, 64),
          typeDisp: sanitizeProviderText(q.typeDisp, 32),
          quoteType: sanitizeProviderText(q.quoteType, 32),
        }));
    } catch (err: unknown) {
      console.warn('Yahoo Finance search failed:', err);
      return [];
    }
  }

  /**
   * Resolves an ISIN into the most appropriate market ticker symbol.
   */
  async resolveTickerFromIsin(isin: string): Promise<ResolvedSymbolResult | null> {
    const quotes = await this.searchYahooSymbols(isin);
    if (!quotes || quotes.length === 0) return null;

    // Prioritize European EUR exchanges (.AS, .DE, .PA, .MI, .MC) for UCITS ETFs
    const eurExchangeMatch = quotes.find((q) => /\.(AS|DE|PA|MI|MC|F)$/i.test(q.symbol));
    const etfMatch = quotes.find((q) => q.quoteType === 'ETF' || q.quoteType === 'MUTUALFUND');
    const bestMatch = eurExchangeMatch || etfMatch || quotes[0];

    return {
      symbol: bestMatch.symbol,
      name: bestMatch.longname || bestMatch.shortname,
      exchange: bestMatch.exchDisp || bestMatch.exchange,
      quotes,
    };
  }

  private async resolveAndFetchSnapshot(snapshot: {
    isin: string;
    ticker: string;
  }): Promise<QuoteFetchResult> {
    const cleanTicker = snapshot.ticker.trim();
    const cleanIsin = snapshot.isin.trim();

    if (!cleanTicker && cleanIsin) {
      const resolved = await this.resolveTickerFromIsin(cleanIsin);
      if (!resolved?.symbol) {
        return {
          isin: cleanIsin,
          ticker: '',
          success: false,
          error: UI_MESSAGES.quotes.tickerRequired,
        };
      }

      const quote = await this.fetchQuote(resolved.symbol, cleanIsin);
      return {
        ...quote,
        ticker: quote.ticker || resolved.symbol,
        name: quote.name || resolved.name,
      };
    }

    return this.fetchQuote(cleanTicker, cleanIsin);
  }
}
