import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { UI_MESSAGES } from '../constants/ui-messages';
import { QuoteFetchResult, YahooChartResponse } from '../models/quote.model';
import {
  isValidPositivePrice,
  normalizeCurrencyCode,
  sanitizeProviderText,
  validateQuoteNumbers,
} from '../utils/market-quote.utils';
import { QuoteProvider, QuoteRequestContext } from './quote-provider.model';
import { buildYahooChartUrl } from './quote-url-builder';

@Injectable({
  providedIn: 'root',
})
export class YahooCorsQuoteProvider implements QuoteProvider {
  readonly type = 'yahoo_cors' as const;
  private readonly http = inject(HttpClient);

  async fetchQuote(context: QuoteRequestContext): Promise<QuoteFetchResult> {
    const { ticker, isin, apiSettings } = context;
    const requestUrl = buildYahooChartUrl(ticker, { corsProxyUrl: apiSettings.corsProxyUrl });

    const response = await firstValueFrom(
      this.http.get<YahooChartResponse>(requestUrl).pipe(timeout(10000)),
    );

    if (!response || typeof response !== 'object') {
      return {
        isin,
        ticker,
        success: false,
        error: UI_MESSAGES.quotes.yahooInvalidResponse,
      };
    }

    if (response.chart?.error) {
      return {
        isin,
        ticker,
        success: false,
        error:
          sanitizeProviderText(response.chart.error.description) || UI_MESSAGES.quotes.yahooError,
      };
    }

    const result = Array.isArray(response.chart?.result) ? response.chart.result[0] : undefined;
    const meta = result?.meta;
    if (!meta || typeof meta !== 'object') {
      return {
        isin,
        ticker,
        success: false,
        error: UI_MESSAGES.quotes.yahooSymbolNotFound,
      };
    }

    const rawPrice = meta.regularMarketPrice;
    if (!isValidPositivePrice(rawPrice)) {
      return {
        isin,
        ticker,
        success: false,
        error: UI_MESSAGES.quotes.yahooInvalidPrice,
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
}
