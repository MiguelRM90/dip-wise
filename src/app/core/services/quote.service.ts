import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { Asset } from '../models/asset.model';
import {
  QuoteFetchResult,
  ResolvedSymbolResult,
  YahooChartResponse,
  YahooSearchQuote,
  YahooSearchResponse,
} from '../models/quote.model';
import {
  buildCustomProxyUrl,
  isValidPositivePrice,
  normalizeCurrencyCode,
  sanitizeProviderText,
  settleWithConcurrency,
  validateHttpsUrl,
  validateQuoteNumbers,
} from '../utils/market-quote.utils';
import { StorageService } from './storage.service';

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
  private readonly storage = inject(StorageService);

  readonly isUpdating = signal<boolean>(false);
  readonly lastSyncTimestamp = signal<string | null>(this.loadLastSyncTimestamp());

  private loadLastSyncTimestamp(): string | null {
    try {
      const raw = localStorage.getItem('dipwise_last_sync');
      if (typeof raw === 'string' && raw.length <= 64 && !Number.isNaN(Date.parse(raw))) {
        return raw;
      }
    } catch {
      // Storage access unavailable
    }
    return null;
  }

  /**
   * Refreshes market quotes for all assets in the portfolio with bounded concurrency
   */
  async updateAllQuotes(): Promise<{ successCount: number; failureCount: number }> {
    const snapshots: AssetQuoteSnapshot[] = this.storage.assets().map((asset) => ({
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
        this.storage.updateAssetStatus(snap.id, 'loading', 'Fetching live market quote...');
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
                error: 'Network connection failed',
              };

        if (outcome.success && outcome.price !== undefined) {
          successCount++;
        } else {
          failureCount++;
        }

        this.storage.applyAssetQuoteResult(snap.id, snap.ticker, outcome, nowIso);
      });

      this.lastSyncTimestamp.set(nowIso);
      try {
        localStorage.setItem('dipwise_last_sync', nowIso);
      } catch {
        // Storage failure ignore
      }

      return { successCount, failureCount };
    } finally {
      this.isUpdating.set(false);
    }
  }

  /**
   * Updates quote for a single asset in the store without mutating the input object
   */
  async updateSingleAssetQuote(asset: Asset): Promise<QuoteFetchResult> {
    const snapshot: AssetQuoteSnapshot = {
      id: asset.id,
      isin: asset.isin,
      ticker: asset.ticker,
    };

    this.storage.updateAssetStatus(snapshot.id, 'loading', 'Fetching market quote...');
    const result = await this.resolveAndFetchSnapshot(snapshot);
    const nowIso = new Date().toISOString();

    this.storage.applyAssetQuoteResult(snapshot.id, snapshot.ticker, result, nowIso);
    return result;
  }

  /**
   * Pure, side-effect-free quote fetch for previews and asset modal lookups
   */
  async fetchQuote(ticker: string, isin = ''): Promise<QuoteFetchResult> {
    const cleanTicker = ticker.trim();
    const cleanIsin = isin.trim();

    if (!cleanTicker) {
      return {
        isin: cleanIsin,
        ticker: cleanTicker,
        success: false,
        error: 'Ticker symbol is required for automated quotes',
      };
    }

    const { provider, apiKey, corsProxyUrl, customProxyUrlTemplate } =
      this.storage.settings().apiSettings;

    try {
      switch (provider) {
        case 'yahoo_cors':
          return await this.fetchYahooCorsQuote(cleanTicker, cleanIsin, corsProxyUrl);

        case 'fmp':
          return await this.fetchFmpQuote(cleanTicker, cleanIsin, apiKey);

        case 'alphavantage':
          return await this.fetchAlphaVantageQuote(cleanTicker, cleanIsin, apiKey);

        case 'custom_proxy':
          return await this.fetchCustomProxyQuote(cleanTicker, cleanIsin, customProxyUrlTemplate);

        default:
          return await this.fetchYahooCorsQuote(cleanTicker, cleanIsin, corsProxyUrl);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Market request failed';
      return {
        isin: cleanIsin,
        ticker: cleanTicker,
        success: false,
        error: msg,
      };
    }
  }

  /**
   * Searches Yahoo Finance for symbols matching an ISIN or search query
   */
  async searchYahooSymbols(query: string): Promise<YahooSearchQuote[]> {
    const cleanQuery = query.trim();
    if (!cleanQuery) return [];

    const proxyBase = this.storage.settings().apiSettings.corsProxyUrl;

    try {
      const requestUrl = this.getYahooSearchUrl(cleanQuery, proxyBase);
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
   * Resolves an ISIN into the most appropriate market ticker symbol
   */
  async resolveTickerFromIsin(isin: string): Promise<ResolvedSymbolResult | null> {
    const quotes = await this.searchYahooSymbols(isin);
    if (!quotes || quotes.length === 0) return null;

    // Prioritize European EUR exchanges (.AS, .DE, .PA, .MI, .MC) for UCITS ETFs
    const eurExchangeMatch = quotes.find((q) => /\.(AS|DE|PA|MI|MC|F)$/i.test(q.symbol));

    // Secondary: Any ETF or mutual fund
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
          error: 'Ticker symbol is required for automated quotes',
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

  private async fetchYahooCorsQuote(
    ticker: string,
    isin: string,
    corsProxyUrl: string,
  ): Promise<QuoteFetchResult> {
    const requestUrl = this.getYahooChartUrl(ticker, corsProxyUrl);

    const response = await firstValueFrom(
      this.http.get<YahooChartResponse>(requestUrl).pipe(timeout(10000)),
    );

    if (!response || typeof response !== 'object') {
      return {
        isin,
        ticker,
        success: false,
        error: 'Invalid response from Yahoo Finance',
      };
    }

    if (response.chart?.error) {
      return {
        isin,
        ticker,
        success: false,
        error: sanitizeProviderText(response.chart.error.description) || 'Yahoo Finance error',
      };
    }

    const result = Array.isArray(response.chart?.result) ? response.chart.result[0] : undefined;
    const meta = result?.meta;
    if (!meta || typeof meta !== 'object') {
      return {
        isin,
        ticker,
        success: false,
        error: 'Symbol not found on Yahoo Finance',
      };
    }

    const rawPrice = meta.regularMarketPrice;
    if (!isValidPositivePrice(rawPrice)) {
      return {
        isin,
        ticker,
        success: false,
        error: 'Invalid market price in Yahoo Finance response',
      };
    }

    const quoteSeries = result.indicators?.quote?.[0];
    const barHighs = Array.isArray(quoteSeries?.high)
      ? quoteSeries.high.filter(isValidPositivePrice)
      : [];
    const barCloses = Array.isArray(quoteSeries?.close)
      ? quoteSeries.close.filter(isValidPositivePrice)
      : [];
    const historicalSeries = barHighs.length > 0 ? barHighs : barCloses;

    const valid52w = isValidPositivePrice(meta.fiftyTwoWeekHigh) ? meta.fiftyTwoWeekHigh : undefined;
    const validDayHigh = isValidPositivePrice(meta.regularMarketDayHigh)
      ? meta.regularMarketDayHigh
      : undefined;

    let athSource: QuoteFetchResult['athSource'];
    let rawAth: number | undefined;

    if (historicalSeries.length > 0) {
      athSource = 'all_time';
      rawAth = Math.max(rawPrice, ...historicalSeries, valid52w ?? 0, validDayHigh ?? 0);
    } else if (valid52w !== undefined) {
      athSource = '52w';
      rawAth = Math.max(rawPrice, valid52w, validDayHigh ?? 0);
    } else {
      athSource = 'none';
      rawAth = undefined;
    }

    const validated = validateQuoteNumbers(rawPrice, rawAth);
    if (!validated.valid) {
      return {
        isin,
        ticker,
        success: false,
        error: validated.error,
      };
    }

    return {
      isin,
      ticker,
      price: validated.price,
      ath: validated.ath,
      athSource,
      name: sanitizeProviderText(meta.shortName) || sanitizeProviderText(meta.longName),
      currency: normalizeCurrencyCode(meta.currency),
      success: true,
    };
  }

  private async fetchFmpQuote(
    ticker: string,
    isin: string,
    apiKey: string,
  ): Promise<QuoteFetchResult> {
    const cleanKey = apiKey.trim();
    if (!cleanKey) {
      return {
        isin,
        ticker,
        success: false,
        error: 'FinancialModelingPrep API key missing in Settings',
      };
    }

    interface FmpItem {
      price?: unknown;
      yearHigh?: unknown;
      name?: unknown;
      currency?: unknown;
    }

    const url = `https://financialmodelingprep.com/api/v3/quote/${encodeURIComponent(ticker)}?apikey=${encodeURIComponent(cleanKey)}`;
    const data = await firstValueFrom(this.http.get<FmpItem[]>(url).pipe(timeout(10000)));

    if (!Array.isArray(data) || data.length === 0 || data[0] === null || typeof data[0] !== 'object') {
      return {
        isin,
        ticker,
        success: false,
        error: 'No quote returned from FMP',
      };
    }

    const item = data[0];
    const validated = validateQuoteNumbers(item.price, item.yearHigh);
    if (!validated.valid) {
      return {
        isin,
        ticker,
        success: false,
        error: validated.error,
      };
    }

    return {
      isin,
      ticker,
      price: validated.price,
      ath: validated.ath,
      athSource: validated.ath !== undefined ? '52w' : 'none',
      name: sanitizeProviderText(item.name),
      currency: normalizeCurrencyCode(item.currency),
      success: true,
    };
  }

  private async fetchAlphaVantageQuote(
    ticker: string,
    isin: string,
    apiKey: string,
  ): Promise<QuoteFetchResult> {
    const cleanKey = apiKey.trim();
    if (!cleanKey) {
      return {
        isin,
        ticker,
        success: false,
        error: 'Alpha Vantage API key missing in Settings',
      };
    }

    interface AvResponse {
      'Global Quote'?: {
        '05. price'?: unknown;
      };
      Note?: unknown;
      Information?: unknown;
      'Error Message'?: unknown;
    }

    const url = `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${encodeURIComponent(ticker)}&apikey=${encodeURIComponent(cleanKey)}`;
    const data = await firstValueFrom(this.http.get<AvResponse>(url).pipe(timeout(10000)));

    if (!data || typeof data !== 'object') {
      return {
        isin,
        ticker,
        success: false,
        error: 'Invalid response from Alpha Vantage',
      };
    }

    const apiMessage =
      sanitizeProviderText(data['Error Message']) ||
      sanitizeProviderText(data.Note) ||
      sanitizeProviderText(data.Information);
    if (apiMessage) {
      return {
        isin,
        ticker,
        success: false,
        error: apiMessage,
      };
    }

    const rawPriceText = data['Global Quote']?.['05. price'];
    if (typeof rawPriceText !== 'string' || !rawPriceText.trim()) {
      return {
        isin,
        ticker,
        success: false,
        error: 'No quote returned from Alpha Vantage',
      };
    }

    const rawPrice = Number(rawPriceText.trim());
    const validated = validateQuoteNumbers(rawPrice);
    if (!validated.valid) {
      return {
        isin,
        ticker,
        success: false,
        error: validated.error,
      };
    }

    // Alpha Vantage GLOBAL_QUOTE only provides the daily high, not historical ATH
    return {
      isin,
      ticker,
      price: validated.price,
      ath: undefined,
      athSource: 'none',
      success: true,
    };
  }

  private async fetchCustomProxyQuote(
    ticker: string,
    isin: string,
    urlTemplate: string,
  ): Promise<QuoteFetchResult> {
    const built = buildCustomProxyUrl(urlTemplate, ticker, isin);
    if (!built.valid) {
      return {
        isin,
        ticker,
        success: false,
        error: built.error,
      };
    }

    interface GenericQuote {
      price?: unknown;
      ath?: unknown;
      name?: unknown;
      currency?: unknown;
    }

    const data = await firstValueFrom(this.http.get<GenericQuote>(built.url).pipe(timeout(10000)));

    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return {
        isin,
        ticker,
        success: false,
        error: 'Invalid JSON response from custom proxy',
      };
    }

    const validated = validateQuoteNumbers(data.price, data.ath);
    if (!validated.valid) {
      return {
        isin,
        ticker,
        success: false,
        error: validated.error,
      };
    }

    return {
      isin,
      ticker,
      price: validated.price,
      ath: validated.ath,
      athSource: validated.ath !== undefined ? 'all_time' : 'none',
      name: sanitizeProviderText(data.name),
      currency: normalizeCurrencyCode(data.currency),
      success: true,
    };
  }

  private getYahooSearchUrl(cleanQuery: string, proxyBase?: string): string {
    const trimmedProxy = proxyBase?.trim() ?? '';
    const isLocalhost =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

    if (isLocalhost && (!trimmedProxy || trimmedProxy.includes('allorigins.win'))) {
      return `/api/yahoo/search?q=${encodeURIComponent(cleanQuery)}&quotesCount=6&newsCount=0`;
    }

    const targetUrl = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(cleanQuery)}&quotesCount=6&newsCount=0`;
    const base = this.resolveCorsProxyBase(trimmedProxy);
    return `${base}${encodeURIComponent(targetUrl)}`;
  }

  private getYahooChartUrl(ticker: string, proxyBase?: string): string {
    const trimmedProxy = proxyBase?.trim() ?? '';
    const isLocalhost =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

    if (isLocalhost && (!trimmedProxy || trimmedProxy.includes('allorigins.win'))) {
      return `/api/yahoo/chart/${encodeURIComponent(ticker)}?interval=1mo&range=max`;
    }

    const targetUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1mo&range=max`;
    const base = this.resolveCorsProxyBase(trimmedProxy);
    return `${base}${encodeURIComponent(targetUrl)}`;
  }

  private resolveCorsProxyBase(trimmedProxy: string): string {
    if (!trimmedProxy) {
      return 'https://api.allorigins.win/raw?url=';
    }

    const validated = validateHttpsUrl(trimmedProxy);
    if (!validated.valid) {
      throw new Error('CORS proxy URL must use HTTPS (https://)');
    }
    return trimmedProxy;
  }
}
