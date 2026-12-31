import { InjectionToken, inject } from '@angular/core';
import { ApiSettings, QuoteProviderType } from '../models/portfolio.model';
import { QuoteFetchResult } from '../models/quote.model';
import { AlphaVantageQuoteProvider } from './alphavantage-quote.provider';
import { CustomProxyQuoteProvider } from './custom-proxy-quote.provider';
import { FmpQuoteProvider } from './fmp-quote.provider';
import { YahooCorsQuoteProvider } from './yahoo-cors-quote.provider';

export interface QuoteRequestContext {
  readonly ticker: string;
  readonly isin: string;
  readonly apiSettings: ApiSettings;
}

export interface QuoteProvider {
  readonly type: QuoteProviderType;
  fetchQuote(context: QuoteRequestContext): Promise<QuoteFetchResult>;
}

export const QUOTE_PROVIDERS = new InjectionToken<readonly QuoteProvider[]>('QUOTE_PROVIDERS', {
  providedIn: 'root',
  factory: () => [
    inject(YahooCorsQuoteProvider),
    inject(FmpQuoteProvider),
    inject(AlphaVantageQuoteProvider),
    inject(CustomProxyQuoteProvider),
  ],
});
