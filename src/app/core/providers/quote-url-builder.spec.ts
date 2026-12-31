import {
  DEFAULT_CORS_PROXY_URL,
  buildAlphaVantageQuoteUrl,
  buildCustomProxyUrl,
  buildFmpQuoteUrl,
  buildYahooChartUrl,
  buildYahooSearchUrl,
  resolveCorsProxyBase,
} from './quote-url-builder';

describe('quote-url-builder (A5)', () => {
  it('should route Yahoo endpoints to local dev proxy on localhost when default proxy is used', () => {
    expect(buildYahooChartUrl('IWDA.AS', { hostname: 'localhost' })).toBe(
      '/api/yahoo/chart/IWDA.AS?interval=1mo&range=max',
    );
    expect(buildYahooSearchUrl('IE00B4L5Y983', { hostname: '127.0.0.1' })).toBe(
      '/api/yahoo/search?q=IE00B4L5Y983&quotesCount=6&newsCount=0',
    );
  });

  it('should use custom HTTPS proxy even on localhost and default proxy on production host', () => {
    const customProxy = 'https://my-proxy.example.com/raw?url=';
    const expectedTarget =
      'https://query1.finance.yahoo.com/v8/finance/chart/IWDA.AS?interval=1mo&range=max';

    expect(
      buildYahooChartUrl('IWDA.AS', { hostname: 'localhost', corsProxyUrl: customProxy }),
    ).toBe(`${customProxy}${encodeURIComponent(expectedTarget)}`);

    expect(buildYahooChartUrl('IWDA.AS', { hostname: 'example.github.io' })).toBe(
      `${DEFAULT_CORS_PROXY_URL}${encodeURIComponent(expectedTarget)}`,
    );
  });

  it('should reject non-HTTPS CORS proxy URLs', () => {
    expect(resolveCorsProxyBase('')).toBe(DEFAULT_CORS_PROXY_URL);
    expect(() => resolveCorsProxyBase('http://insecure.example.com?url=')).toThrowError(/HTTPS/);
  });

  it('should URL-encode tickers, queries, and API keys for FMP and Alpha Vantage', () => {
    const trickyKey = 'a&b=c+d';
    const encoded = encodeURIComponent(trickyKey);

    expect(buildFmpQuoteUrl('BRK.B', ` ${trickyKey} `)).toBe(
      `https://financialmodelingprep.com/api/v3/quote/BRK.B?apikey=${encoded}`,
    );
    expect(buildAlphaVantageQuoteUrl('BRK.B', ` ${trickyKey} `)).toBe(
      `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=BRK.B&apikey=${encoded}`,
    );
  });

  it('should replace all {ticker} and {isin} tokens in custom proxy templates', () => {
    const built = buildCustomProxyUrl(
      'https://proxy.example.com/{ticker}?sym={ticker}&id={isin}&ref={isin}',
      'IWDA.AS',
      'IE00B4L5Y983',
    );
    expect(built).toEqual({
      valid: true,
      url: 'https://proxy.example.com/IWDA.AS?sym=IWDA.AS&id=IE00B4L5Y983&ref=IE00B4L5Y983',
    });
  });
});
