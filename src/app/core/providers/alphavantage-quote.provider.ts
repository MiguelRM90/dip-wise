import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { UI_MESSAGES } from '../constants/ui-messages';
import { QuoteFetchResult } from '../models/quote.model';
import { sanitizeProviderText, validateQuoteNumbers } from '../utils/market-quote.utils';
import { QuoteProvider, QuoteRequestContext } from './quote-provider.model';
import { buildAlphaVantageQuoteUrl } from './quote-url-builder';

interface AvResponse {
  'Global Quote'?: {
    '05. price'?: unknown;
  };
  Note?: unknown;
  Information?: unknown;
  'Error Message'?: unknown;
}

@Injectable({
  providedIn: 'root',
})
export class AlphaVantageQuoteProvider implements QuoteProvider {
  readonly type = 'alphavantage' as const;
  private readonly http = inject(HttpClient);

  async fetchQuote(context: QuoteRequestContext): Promise<QuoteFetchResult> {
    const { ticker, isin, apiSettings } = context;
    const cleanKey = apiSettings.apiKey.trim();
    if (!cleanKey) {
      return {
        isin,
        ticker,
        success: false,
        error: UI_MESSAGES.quotes.avMissingApiKey,
      };
    }

    const url = buildAlphaVantageQuoteUrl(ticker, cleanKey);
    const data = await firstValueFrom(this.http.get<AvResponse>(url).pipe(timeout(10000)));

    if (!data || typeof data !== 'object') {
      return {
        isin,
        ticker,
        success: false,
        error: UI_MESSAGES.quotes.avInvalidResponse,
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
        error: UI_MESSAGES.quotes.avEmptyQuote,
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
}
