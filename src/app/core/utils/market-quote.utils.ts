import { UI_MESSAGES } from '../constants/ui-messages';
import { AthSource } from '../models/quote.model';

export const MAX_VALID_QUOTE_PRICE = 1_000_000_000;
export const MIN_ATH_TO_PRICE_RATIO = 0.5;

export function isValidPositivePrice(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= MAX_VALID_QUOTE_PRICE;
}

export function roundQuoteValue(value: number): number {
  return value >= 1 ? Math.round(value * 100) / 100 : Math.round(value * 10000) / 10000;
}

export function validateQuoteNumbers(
  rawPrice: unknown,
  rawAth?: unknown,
): { valid: true; price: number; ath?: number } | { valid: false; error: string } {
  if (!isValidPositivePrice(rawPrice)) {
    return { valid: false, error: UI_MESSAGES.quotes.invalidPrice };
  }

  const price = roundQuoteValue(rawPrice);
  if (price <= 0) {
    return { valid: false, error: UI_MESSAGES.quotes.invalidPrice };
  }

  if (rawAth === undefined || rawAth === null) {
    return { valid: true, price };
  }

  if (!isValidPositivePrice(rawAth) || rawAth < rawPrice * MIN_ATH_TO_PRICE_RATIO) {
    return { valid: false, error: UI_MESSAGES.quotes.invalidAth };
  }

  return { valid: true, price, ath: roundQuoteValue(Math.max(rawAth, rawPrice)) };
}

export function resolveAthPrice(params: {
  previousAth: number;
  fetchedPrice: number;
  fetchedAth?: number;
  athSource?: AthSource;
}): number {
  const safePrev =
    Number.isFinite(params.previousAth) && params.previousAth > 0 ? params.previousAth : 0;
  const safeFetchedAth =
    typeof params.fetchedAth === 'number' &&
    Number.isFinite(params.fetchedAth) &&
    params.fetchedAth > 0
      ? params.fetchedAth
      : 0;

  if (params.athSource === 'all_time' && safeFetchedAth > 0) {
    // True historical ATH replaces sticky values caused by splits or typos
    return Math.max(safeFetchedAth, params.fetchedPrice);
  }

  if (params.athSource === '52w' && safeFetchedAth > 0) {
    return Math.max(safePrev, safeFetchedAth, params.fetchedPrice);
  }

  return Math.max(safePrev, params.fetchedPrice);
}

export function normalizeCurrencyCode(raw: unknown): string | undefined {
  if (typeof raw !== 'string') {
    return undefined;
  }
  const trimmed = raw.trim();
  if (!/^[A-Za-z]{3}$/.test(trimmed)) {
    return undefined;
  }
  // Preserve British pence casing returned by LSE listings on Yahoo Finance
  if (trimmed === 'GBp') {
    return 'GBp';
  }
  return trimmed.toUpperCase();
}

export function formatCurrencySymbol(currency?: string): string {
  const normalized = normalizeCurrencyCode(currency);
  if (!normalized || normalized === 'EUR') {
    return '€';
  }
  if (normalized === 'USD') {
    return '$';
  }
  if (normalized === 'GBP') {
    return '£';
  }
  if (normalized === 'JPY') {
    return '¥';
  }
  return normalized;
}

export function isNonEurCurrency(currency?: string): boolean {
  const code = normalizeCurrencyCode(currency);
  return code !== undefined && code !== 'EUR';
}

export function sanitizeProviderText(raw: unknown, maxLength = 160): string | undefined {
  if (typeof raw !== 'string') {
    return undefined;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return undefined;
  }
  return trimmed.slice(0, maxLength);
}

export function validateHttpsUrl(
  rawUrl: string,
): { valid: true; url: string } | { valid: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: UI_MESSAGES.quotes.httpsRequired };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: UI_MESSAGES.quotes.invalidHttpsUrl };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: UI_MESSAGES.quotes.httpsRequired };
  }

  if (!parsed.hostname || parsed.username || parsed.password) {
    return { valid: false, error: UI_MESSAGES.quotes.invalidHttpsUrl };
  }

  return { valid: true, url: parsed.toString() };
}

export function buildCustomProxyUrl(
  urlTemplate: string,
  ticker: string,
  isin: string,
): { valid: true; url: string } | { valid: false; error: string } {
  const trimmed = urlTemplate.trim();
  if (!trimmed) {
    return { valid: false, error: UI_MESSAGES.quotes.customProxyMissingTemplate };
  }

  const substituted = trimmed
    .replaceAll('{ticker}', encodeURIComponent(ticker))
    .replaceAll('{isin}', encodeURIComponent(isin));

  const validated = validateHttpsUrl(substituted);
  if (!validated.valid) {
    return {
      valid: false,
      error:
        validated.error === UI_MESSAGES.quotes.httpsRequired
          ? UI_MESSAGES.quotes.customProxyHttpsRequired
          : UI_MESSAGES.quotes.customProxyInvalidTemplate,
    };
  }

  return validated;
}

export async function settleWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  if (items.length === 0) {
    return [];
  }

  const limit = Math.max(1, Math.min(items.length, Math.floor(concurrency)));
  const results = new Array<PromiseSettledResult<R>>(items.length);
  let nextIndex = 0;

  const runWorker = async (): Promise<void> => {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex++;
      try {
        const value = await worker(items[currentIndex], currentIndex);
        results[currentIndex] = { status: 'fulfilled', value };
      } catch (reason: unknown) {
        results[currentIndex] = { status: 'rejected', reason };
      }
    }
  };

  await Promise.all(Array.from({ length: limit }, () => runWorker()));
  return results;
}
