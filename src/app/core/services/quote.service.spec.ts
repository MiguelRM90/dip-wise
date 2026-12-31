import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { UI_MESSAGES } from '../constants/ui-messages';
import { Asset } from '../models/asset.model';
import { QUOTE_PROVIDERS, QuoteProvider } from '../providers/quote-provider.model';
import {
  formatCurrencySymbol,
  isNonEurCurrency,
  normalizeCurrencyCode,
  resolveAthPrice,
} from '../utils/market-quote.utils';
import { PORTFOLIO_STORAGE_KEY } from '../utils/storage-migration.utils';
import { PortfolioStore } from './portfolio.store';
import { QuoteService } from './quote.service';

describe('QuoteService & market quote utils', () => {
  let service: QuoteService;
  let store: PortfolioStore;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [PortfolioStore, QuoteService, provideHttpClient(), provideHttpClientTesting()],
    });
    store = TestBed.inject(PortfolioStore);
    service = TestBed.inject(QuoteService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    try {
      httpMock.verify();
    } finally {
      localStorage.clear();
    }
  });

  describe('resolveAthPrice & currency utils (F5, F6)', () => {
    it('should replace sticky inflated ATH when source is all_time', () => {
      expect(
        resolveAthPrice({
          previousAth: 999,
          fetchedPrice: 100,
          fetchedAth: 133.43,
          athSource: 'all_time',
        }),
      ).toBe(133.43);
    });

    it('should preserve higher previous ATH when source is 52w', () => {
      expect(
        resolveAthPrice({
          previousAth: 200,
          fetchedPrice: 100,
          fetchedAth: 150,
          athSource: '52w',
        }),
      ).toBe(200);
    });

    it('should preserve manual ATH when source is none and bump if current price exceeds it', () => {
      expect(
        resolveAthPrice({
          previousAth: 180,
          fetchedPrice: 100,
          athSource: 'none',
        }),
      ).toBe(180);

      expect(
        resolveAthPrice({
          previousAth: 180,
          fetchedPrice: 210,
          athSource: 'none',
        }),
      ).toBe(210);
    });

    it('should normalize currency codes and preserve GBp casing', () => {
      expect(normalizeCurrencyCode('eur')).toBe('EUR');
      expect(normalizeCurrencyCode('USD')).toBe('USD');
      expect(normalizeCurrencyCode('GBp')).toBe('GBp');
      expect(normalizeCurrencyCode('chf')).toBe('CHF');
      expect(normalizeCurrencyCode('EU')).toBeUndefined();
      expect(normalizeCurrencyCode('123')).toBeUndefined();
      expect(normalizeCurrencyCode(null)).toBeUndefined();

      expect(formatCurrencySymbol('EUR')).toBe('€');
      expect(formatCurrencySymbol('USD')).toBe('$');
      expect(formatCurrencySymbol('GBP')).toBe('£');
      expect(formatCurrencySymbol('GBp')).toBe('GBp');
      expect(formatCurrencySymbol('CHF')).toBe('CHF');

      expect(isNonEurCurrency('EUR')).toBe(false);
      expect(isNonEurCurrency('USD')).toBe(true);
      expect(isNonEurCurrency('GBp')).toBe(true);
      expect(isNonEurCurrency(undefined)).toBe(false);
    });
  });

  describe('Yahoo Finance parsing & ATH (F4, F6, S2)', () => {
    it('should request range=max&interval=1mo and compute true ATH from monthly highs', async () => {
      const promise = service.fetchQuote('ICLN', 'US4642882249');

      const req = httpMock.expectOne((r) => r.url.includes('ICLN') && r.url.includes('interval=1mo&range=max'));
      req.flush({
        chart: {
          result: [
            {
              meta: {
                currency: 'USD',
                symbol: 'ICLN',
                regularMarketPrice: 14.77,
                fiftyTwoWeekHigh: 23.78,
                shortName: 'iShares Global Clean Energy',
              },
              indicators: {
                quote: [
                  {
                    high: [20.1, null, 53.12, 19.5],
                  },
                ],
              },
            },
          ],
          error: null,
        },
      });

      const result = await promise;
      expect(result.success).toBe(true);
      expect(result.price).toBe(14.77);
      expect(result.ath).toBe(53.12);
      expect(result.athSource).toBe('all_time');
      expect(result.currency).toBe('USD');
    });

    it('should reject invalid or negative Yahoo prices', async () => {
      const promise = service.fetchQuote('BAD.AS');
      const req = httpMock.expectOne((r) => r.url.includes('BAD.AS'));
      req.flush({
        chart: {
          result: [
            {
              meta: {
                currency: 'EUR',
                regularMarketPrice: -5,
                fiftyTwoWeekHigh: 100,
              },
            },
          ],
        },
      });

      const result = await promise;
      expect(result.success).toBe(false);
      expect(result.error).toBe(UI_MESSAGES.quotes.yahooInvalidPrice);
    });

    it('should filter malformed entries from searchYahooSymbols', async () => {
      const promise = service.searchYahooSymbols('IE00B4L5Y983');
      const req = httpMock.expectOne((r) => r.url.includes('IE00B4L5Y983'));
      req.flush({
        quotes: [
          null,
          { symbol: '' },
          { symbol: 'A'.repeat(40) },
          { symbol: 'IWDA.AS', shortname: '  MSCI World  ', exchDisp: 'Amsterdam' },
        ],
      });

      const quotes = await promise;
      expect(quotes).toEqual([
        {
          symbol: 'IWDA.AS',
          shortname: 'MSCI World',
          longname: undefined,
          exchange: undefined,
          exchDisp: 'Amsterdam',
          typeDisp: undefined,
          quoteType: undefined,
        },
      ]);
    });
  });

  describe('Provider validation (F4, S2)', () => {
    it('should ignore Alpha Vantage daily high (03. high) and preserve manual ATH', async () => {
      store.updateSettings({
        apiSettings: {
          ...store.settings().apiSettings,
          provider: 'alphavantage',
          apiKey: 'demo-key',
        },
      });

      const asset: Asset = {
        id: 'av-1',
        isin: 'IE00B4L5Y983',
        ticker: 'IWDA.AS',
        name: 'MSCI World',
        category: 'equity',
        baseWeightPercentage: 100,
        currentPrice: 90,
        athPrice: 120,
      };
      store.assets.set([asset]);

      const promise = service.updateSingleAssetQuote(asset);
      const req = httpMock.expectOne((r) => r.url.includes('alphavantage.co'));
      req.flush({
        'Global Quote': {
          '05. price': '95.50',
          '03. high': '96.10',
        },
      });

      const result = await promise;
      expect(result.success).toBe(true);
      expect(result.ath).toBeUndefined();
      expect(result.athSource).toBe('none');

      const stored = store.assets()[0];
      expect(stored.currentPrice).toBe(95.5);
      expect(stored.athPrice).toBe(120);
      expect(stored.statusMessage).toContain('ATH manual conservado');
    });

    it('should treat Alpha Vantage rate-limit Note as an error', async () => {
      store.updateSettings({
        apiSettings: {
          ...store.settings().apiSettings,
          provider: 'alphavantage',
          apiKey: 'demo-key',
        },
      });

      const promise = service.fetchQuote('IWDA.AS');
      const req = httpMock.expectOne((r) => r.url.includes('alphavantage.co'));
      req.flush({ Note: 'API call frequency limit reached.' });

      const result = await promise;
      expect(result.success).toBe(false);
      expect(result.error).toContain('API call frequency');
    });

    it('should reject corrupt ATH (< 0.5 * price) from custom proxy', async () => {
      store.updateSettings({
        apiSettings: {
          ...store.settings().apiSettings,
          provider: 'custom_proxy',
          customProxyUrlTemplate: 'https://proxy.example.com/quote?ticker={ticker}',
        },
      });

      const promise = service.fetchQuote('IWDA.AS');
      const req = httpMock.expectOne('https://proxy.example.com/quote?ticker=IWDA.AS');
      req.flush({ price: 100, ath: 40, currency: 'EUR' });

      const result = await promise;
      expect(result.success).toBe(false);
      expect(result.error).toBe(UI_MESSAGES.quotes.invalidAth);
    });

    it('should reject non-finite or excessive prices from FMP', async () => {
      store.updateSettings({
        apiSettings: {
          ...store.settings().apiSettings,
          provider: 'fmp',
          apiKey: 'demo-key',
        },
      });

      const promise = service.fetchQuote('IWDA.AS');
      const req = httpMock.expectOne((r) => r.url.includes('financialmodelingprep.com'));
      req.flush([{ price: 2_000_000_000, yearHigh: 2_100_000_000 }]);

      const result = await promise;
      expect(result.success).toBe(false);
      expect(result.error).toBe(UI_MESSAGES.quotes.invalidPrice);
    });
  });

  describe('API key encoding & custom proxy hardening (S4, S5)', () => {
    it('should URL-encode special characters in Alpha Vantage and FMP API keys', async () => {
      const trickyKey = 'ab&cd=ef+gh#ij kl';
      const encoded = encodeURIComponent(trickyKey);

      store.updateSettings({
        apiSettings: {
          ...store.settings().apiSettings,
          provider: 'alphavantage',
          apiKey: `  ${trickyKey}  `,
        },
      });

      const avPromise = service.fetchQuote('IWDA.AS');
      const avReq = httpMock.expectOne(
        `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=IWDA.AS&apikey=${encoded}`,
      );
      avReq.flush({ 'Global Quote': { '05. price': '101.25' } });
      expect((await avPromise).success).toBe(true);

      store.updateSettings({
        apiSettings: {
          ...store.settings().apiSettings,
          provider: 'fmp',
          apiKey: trickyKey,
        },
      });

      const fmpPromise = service.fetchQuote('IWDA.AS');
      const fmpReq = httpMock.expectOne(
        `https://financialmodelingprep.com/api/v3/quote/IWDA.AS?apikey=${encoded}`,
      );
      fmpReq.flush([{ price: 101.25, yearHigh: 120 }]);
      expect((await fmpPromise).success).toBe(true);
    });

    it('should reject non-HTTPS, relative, or credentialed custom proxy URLs without sending requests', async () => {
      const invalidTemplates = [
        'http://proxy.example.com/quote?ticker={ticker}',
        '/api/custom?ticker={ticker}',
        'https://user:pass@proxy.example.com/quote?ticker={ticker}',
      ];

      for (const template of invalidTemplates) {
        store.updateSettings({
          apiSettings: {
            ...store.settings().apiSettings,
            provider: 'custom_proxy',
            customProxyUrlTemplate: template,
          },
        });

        const result = await service.fetchQuote('IWDA.AS', 'IE00B4L5Y983');
        expect(result.success).toBe(false);
        expect(result.error).toBeDefined();
      }
    });

    it('should replace all occurrences of {ticker} and {isin} in custom proxy templates', async () => {
      store.updateSettings({
        apiSettings: {
          ...store.settings().apiSettings,
          provider: 'custom_proxy',
          customProxyUrlTemplate:
            'https://proxy.example.com/{ticker}?sym={ticker}&id={isin}&ref={isin}',
        },
      });

      const promise = service.fetchQuote('IWDA.AS', 'IE00B4L5Y983');
      const req = httpMock.expectOne(
        'https://proxy.example.com/IWDA.AS?sym=IWDA.AS&id=IE00B4L5Y983&ref=IE00B4L5Y983',
      );
      req.flush({ price: 102.5, ath: 110, currency: 'EUR' });

      const result = await promise;
      expect(result.success).toBe(true);
      expect(result.price).toBe(102.5);
    });
  });

  describe('Immutability, side-effect-free fetch & concurrency (F8, F9, F10)', () => {
    it('should not mutate frozen asset objects when resolving an empty ticker from ISIN', async () => {
      const frozenAsset = Object.freeze<Asset>({
        id: 'empty-ticker',
        isin: 'IE00B4L5Y983',
        ticker: '',
        name: '',
        category: 'equity',
        baseWeightPercentage: 100,
        currentPrice: 0,
        athPrice: 0,
      });
      store.assets.set([frozenAsset]);

      const promise = service.updateSingleAssetQuote(frozenAsset);

      const searchReq = httpMock.expectOne((r) => r.url.includes('search') && r.url.includes('IE00B4L5Y983'));
      searchReq.flush({
        quotes: [{ symbol: 'IWDA.AS', longname: 'iShares Core MSCI World' }],
      });

      await new Promise((resolve) => setTimeout(resolve, 0));

      const chartReq = httpMock.expectOne((r) => r.url.includes('IWDA.AS') && r.url.includes('interval=1mo&range=max'));
      chartReq.flush({
        chart: {
          result: [
            {
              meta: { currency: 'EUR', regularMarketPrice: 110 },
              indicators: { quote: [{ high: [120] }] },
            },
          ],
        },
      });

      const result = await promise;
      expect(result.success).toBe(true);
      expect(frozenAsset.ticker).toBe('');
      expect(store.assets()[0].ticker).toBe('IWDA.AS');
      expect(store.assets()[0].currency).toBe('EUR');
    });

    it('should perform zero store writes when calling fetchQuote directly', async () => {
      TestBed.flushEffects();
      const beforeRef = store.assets();
      const beforeStorage = localStorage.getItem(PORTFOLIO_STORAGE_KEY);

      const promise = service.fetchQuote('IWDA.AS');
      const req = httpMock.expectOne((r) => r.url.includes('IWDA.AS'));
      req.flush({
        chart: {
          result: [
            {
              meta: { currency: 'EUR', regularMarketPrice: 133.15 },
              indicators: { quote: [{ high: [133.43] }] },
            },
          ],
        },
      });

      const result = await promise;
      TestBed.flushEffects();

      expect(result.success).toBe(true);
      expect(store.assets()).toBe(beforeRef);
      expect(localStorage.getItem(PORTFOLIO_STORAGE_KEY)).toBe(beforeStorage);
    });

    it('should ignore stale in-flight quote response when ticker changed concurrently', async () => {
      const original: Asset = {
        id: 'race-1',
        isin: 'IE00B4L5Y983',
        ticker: 'OLD.AS',
        name: 'Asset Race',
        category: 'equity',
        baseWeightPercentage: 100,
        currentPrice: 100,
        athPrice: 110,
        currency: 'EUR',
      };
      store.assets.set([original]);

      const promise = service.updateSingleAssetQuote(original);

      store.saveAsset({
        ...original,
        ticker: 'NEW.DE',
        currentPrice: 50,
        athPrice: 55,
        currency: 'USD',
      });

      const req = httpMock.expectOne((r) => r.url.includes('OLD.AS'));
      req.flush({
        chart: {
          result: [
            {
              meta: { currency: 'GBP', regularMarketPrice: 999 },
              indicators: { quote: [{ high: [999] }] },
            },
          ],
        },
      });

      await promise;

      const stored = store.assets()[0];
      expect(stored.ticker).toBe('NEW.DE');
      expect(stored.currentPrice).toBe(50);
      expect(stored.athPrice).toBe(55);
      expect(stored.currency).toBe('USD');
    });

    it('should limit concurrent HTTP requests to MAX_CONCURRENCY and reset isUpdating via finally', async () => {
      const assets: Asset[] = Array.from({ length: 7 }, (_, i) => ({
        id: `a-${i}`,
        isin: `IE000000000${i}`,
        ticker: `T${i}.AS`,
        name: `Asset ${i}`,
        category: 'equity',
        baseWeightPercentage: 10,
        currentPrice: 100,
        athPrice: 100,
      }));
      store.assets.set(assets);

      const syncPromise = service.updateAllQuotes();
      expect(service.isUpdating()).toBe(true);

      let maxObservedInFlight = 0;
      let flushed = 0;

      while (flushed < assets.length) {
        const openReqs = httpMock.match((r) => r.url.includes('interval=1mo&range=max'));
        maxObservedInFlight = Math.max(maxObservedInFlight, openReqs.length);
        expect(openReqs.length).toBeLessThanOrEqual(QuoteService.MAX_CONCURRENCY);

        for (const req of openReqs) {
          if (flushed % 2 === 0) {
            req.flush({
              chart: {
                result: [
                  {
                    meta: { currency: 'EUR', regularMarketPrice: 105 },
                    indicators: { quote: [{ high: [120] }] },
                  },
                ],
              },
            });
          } else {
            req.error(new ProgressEvent('error'));
          }
          flushed++;
        }

        await new Promise((resolve) => setTimeout(resolve, 0));
      }

      const summary = await syncPromise;
      expect(maxObservedInFlight).toBe(QuoteService.MAX_CONCURRENCY);
      expect(service.isUpdating()).toBe(false);
      expect(summary.successCount).toBe(4);
      expect(summary.failureCount).toBe(3);
    });
  });

  describe('QuoteProvider strategy delegation (A5)', () => {
    it('should delegate fetchQuote to the injected QUOTE_PROVIDERS strategy without switching', async () => {
      const fakeYahoo: QuoteProvider = {
        type: 'yahoo_cors',
        fetchQuote: vi.fn().mockResolvedValue({
          isin: 'IE00B4L5Y983',
          ticker: 'IWDA.AS',
          price: 123.45,
          ath: 130,
          athSource: 'all_time',
          currency: 'EUR',
          success: true,
        }),
      };

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          PortfolioStore,
          QuoteService,
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: QUOTE_PROVIDERS, useValue: [fakeYahoo] },
        ],
      });

      const strategyService = TestBed.inject(QuoteService);
      const result = await strategyService.fetchQuote('IWDA.AS', 'IE00B4L5Y983');

      expect(fakeYahoo.fetchQuote).toHaveBeenCalledTimes(1);
      expect(result.success).toBe(true);
      expect(result.price).toBe(123.45);
      httpMock = TestBed.inject(HttpTestingController);
    });
  });
});
