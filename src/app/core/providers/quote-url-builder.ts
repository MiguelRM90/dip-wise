import { UI_MESSAGES } from '../constants/ui-messages';
import { buildCustomProxyUrl, validateHttpsUrl } from '../utils/market-quote.utils';

export const DEFAULT_CORS_PROXY_URL = 'https://api.allorigins.win/raw?url=';

export interface ProxiedUrlOptions {
  readonly corsProxyUrl?: string;
  readonly hostname?: string;
}

export function isLocalDevHost(hostname?: string): boolean {
  const host =
    hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '');
  return host === 'localhost' || host === '127.0.0.1';
}

export function resolveCorsProxyBase(corsProxyUrl?: string): string {
  const trimmed = corsProxyUrl?.trim() ?? '';
  if (!trimmed) {
    return DEFAULT_CORS_PROXY_URL;
  }

  const validated = validateHttpsUrl(trimmed);
  if (!validated.valid) {
    throw new Error(UI_MESSAGES.quotes.corsProxyHttpsRequired);
  }
  return trimmed;
}

export function buildCorsProxiedUrl(params: {
  readonly targetUrl: string;
  readonly localDevPath: string;
  readonly corsProxyUrl?: string;
  readonly hostname?: string;
}): string {
  const trimmedProxy = params.corsProxyUrl?.trim() ?? '';
  if (
    isLocalDevHost(params.hostname) &&
    (!trimmedProxy || trimmedProxy.includes('allorigins.win'))
  ) {
    return params.localDevPath;
  }

  const base = resolveCorsProxyBase(trimmedProxy);
  return `${base}${encodeURIComponent(params.targetUrl)}`;
}

export function buildYahooChartUrl(ticker: string, options?: ProxiedUrlOptions): string {
  const encodedTicker = encodeURIComponent(ticker);
  return buildCorsProxiedUrl({
    targetUrl: `https://query1.finance.yahoo.com/v8/finance/chart/${encodedTicker}?interval=1mo&range=max`,
    localDevPath: `/api/yahoo/chart/${encodedTicker}?interval=1mo&range=max`,
    corsProxyUrl: options?.corsProxyUrl,
    hostname: options?.hostname,
  });
}

export function buildYahooSearchUrl(query: string, options?: ProxiedUrlOptions): string {
  const encodedQuery = encodeURIComponent(query);
  return buildCorsProxiedUrl({
    targetUrl: `https://query2.finance.yahoo.com/v1/finance/search?q=${encodedQuery}&quotesCount=6&newsCount=0`,
    localDevPath: `/api/yahoo/search?q=${encodedQuery}&quotesCount=6&newsCount=0`,
    corsProxyUrl: options?.corsProxyUrl,
    hostname: options?.hostname,
  });
}

export function buildFmpQuoteUrl(ticker: string, apiKey: string): string {
  return `https://financialmodelingprep.com/api/v3/quote/${encodeURIComponent(ticker)}?apikey=${encodeURIComponent(apiKey.trim())}`;
}

export function buildAlphaVantageQuoteUrl(ticker: string, apiKey: string): string {
  return `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${encodeURIComponent(ticker)}&apikey=${encodeURIComponent(apiKey.trim())}`;
}

export { buildCustomProxyUrl };
