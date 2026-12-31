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
import { buildCustomProxyUrl } from './quote-url-builder';

interface GenericQuote {
  price?: unknown;
  ath?: unknown;
  name?: unknown;
  currency?: unknown;
}

@Injectable({
  providedIn: 'root',
})
export class CustomProxyQuoteProvider implements QuoteProvider {
  readonly type = 'custom_proxy' as const;
  private readonly http = inject(HttpClient);

  async fetchQuote(context: QuoteRequestContext): Promise<QuoteFetchResult> {
    const { ticker, isin, apiSettings } = context;
    const built = buildCustomProxyUrl(apiSettings.customProxyUrlTemplate, ticker, isin);
    if (!built.valid) {
      return {
        isin,
        ticker,
        success: false,
        error: built.error,
      };
    }

    const data = await firstValueFrom(this.http.get<GenericQuote>(built.url).pipe(timeout(10000)));

    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return {
        isin,
        ticker,
        success: false,
        error: UI_MESSAGES.quotes.customProxyInvalidResponse,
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
}
