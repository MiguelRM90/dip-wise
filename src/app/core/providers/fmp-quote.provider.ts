import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { UI_MESSAGES } from '../constants/ui-messages';
import { QuoteFetchResult } from '../models/quote.model';
import {
  normalizeCurrencyCode,
  sanitizeProviderText,
  validateQuoteNumbers,
} from '../utils/market-quote.utils';
import { QuoteProvider, QuoteRequestContext } from './quote-provider.model';
import { buildFmpQuoteUrl } from './quote-url-builder';

interface FmpItem {
  price?: unknown;
  yearHigh?: unknown;
  name?: unknown;
  currency?: unknown;
}

@Injectable({
  providedIn: 'root',
})
export class FmpQuoteProvider implements QuoteProvider {
  readonly type = 'fmp' as const;
  private readonly http = inject(HttpClient);

  async fetchQuote(context: QuoteRequestContext): Promise<QuoteFetchResult> {
    const { ticker, isin, apiSettings } = context;
    const cleanKey = apiSettings.apiKey.trim();
    if (!cleanKey) {
      return {
        isin,
        ticker,
        success: false,
        error: UI_MESSAGES.quotes.fmpMissingApiKey,
      };
    }

    const url = buildFmpQuoteUrl(ticker, cleanKey);
    const data = await firstValueFrom(this.http.get<FmpItem[]>(url).pipe(timeout(10000)));

    if (!Array.isArray(data) || data.length === 0 || data[0] === null || typeof data[0] !== 'object') {
      return {
        isin,
        ticker,
        success: false,
        error: UI_MESSAGES.quotes.fmpEmptyQuote,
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
}
