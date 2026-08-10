import { describe, expect, it } from 'vitest';

import { BinanceMarketDataAdapter } from './binance-market-data';

describe('BinanceMarketDataAdapter', () => {
  it('normalizes Binance kline rows for chart callers', async () => {
    const adapter = new BinanceMarketDataAdapter({
      fetch: async () =>
        new Response(
          JSON.stringify([
            [1_723_276_800_000, '61000.00', '62000.00', '60500.00', '61800.00', '123.45', 0, '0', 0, '0', '0', '0'],
          ]),
          { status: 200 },
        ),
    });

    await expect(adapter.getCandles('btcusdt', '1m', 120)).resolves.toEqual([
      {
        time: 1_723_276_800,
        open: 61_000,
        high: 62_000,
        low: 60_500,
        close: 61_800,
        volume: 123.45,
      },
    ]);
  });

  it('excludes stablecoin pairs from Auto Universe', async () => {
    const adapter = new BinanceMarketDataAdapter({
      fetch: async (input) => {
        const url = String(input);
        if (url.includes('/ticker/24hr')) {
          return jsonResponse([
            ticker('RLUSDUSDT', 9_000_000),
            ticker('USTCUSDT', 8_000_000),
            ticker('BTCUSDT', 7_000_000),
          ]);
        }
        return jsonResponse(klineRows());
      },
    });

    const quotes = await adapter.scanMarkets({ universe: 'auto', lookbackMinutes: 5 });

    expect(quotes.map((quote) => quote.symbol)).toEqual(['BTCUSDT']);
  });

  it('keeps legitimate markets whose asset name merely ends with a leveraged-token suffix', async () => {
    const adapter = new BinanceMarketDataAdapter({
      fetch: async (input) => {
        const url = String(input);
        if (url.includes('/ticker/24hr')) {
          return jsonResponse([
            ticker('BTCUPUSDT', 9_000_000),
            ticker('JUPUSDT', 8_000_000),
          ]);
        }
        return jsonResponse(klineRows());
      },
    });

    const quotes = await adapter.scanMarkets({ universe: 'auto', lookbackMinutes: 5 });

    expect(quotes.map((quote) => quote.symbol)).toEqual(['JUPUSDT']);
  });

  it('prioritizes held positions before the bounded entry universe', async () => {
    const klineRequests: string[] = [];
    const adapter = new BinanceMarketDataAdapter({
      maxAutoMarkets: 20,
      fetch: async (input) => {
        const url = String(input);
        if (url.includes('/ticker/24hr')) {
          return jsonResponse(Array.from({ length: 20 }, (_, index) => ticker(`COIN${index}USDT`, 20 - index)));
        }
        klineRequests.push(url);
        return jsonResponse(klineRows());
      },
    });

    const quotes = await adapter.scanMarkets({
      universe: 'auto',
      lookbackMinutes: 5,
      includeSymbols: ['HELDUSDT'],
    });

    expect(quotes).toHaveLength(20);
    expect(quotes[0].symbol).toBe('HELDUSDT');
    expect(klineRequests[0]).toContain('symbol=HELDUSDT');
  });

  it('bounds Auto Universe to the 12 most-liquid eligible markets', async () => {
    const adapter = new BinanceMarketDataAdapter({
      fetch: async (input) => {
        const url = String(input);
        if (url.includes('/ticker/24hr')) {
          return jsonResponse([
            ticker('BTCUPUSDT', 100),
            ticker('USDCUSDT', 99),
            ticker('ETHBTC', 98),
            ...Array.from({ length: 14 }, (_, index) => ticker(`COIN${index}USDT`, 14 - index)),
          ]);
        }
        return jsonResponse(klineRows());
      },
    });

    const quotes = await adapter.scanMarkets({ universe: 'auto', lookbackMinutes: 5 });

    expect(quotes).toHaveLength(12);
    expect(quotes.map((quote) => quote.symbol)).toEqual(
      Array.from({ length: 12 }, (_, index) => `COIN${index}USDT`),
    );
  });

  it('keeps usable market observations when an unheld candidate fails', async () => {
    const adapter = new BinanceMarketDataAdapter({
      fetch: async (input) => {
        const url = String(input);
        if (url.includes('/ticker/24hr')) {
          return jsonResponse([ticker('BTCUSDT', 2_000_000), ticker('ETHUSDT', 1_000_000)]);
        }
        if (url.includes('symbol=ETHUSDT')) return new Response('unavailable', { status: 503 });
        return jsonResponse(klineRows());
      },
    });

    const quotes = await adapter.scanMarkets({ universe: 'auto', lookbackMinutes: 5 });

    expect(quotes.map((quote) => quote.symbol)).toEqual(['BTCUSDT']);
  });

  it('rejects malformed symbols before contacting Binance', async () => {
    let requests = 0;
    const adapter = new BinanceMarketDataAdapter({
      fetch: async () => {
        requests += 1;
        return jsonResponse([]);
      },
    });

    await expect(adapter.getCandles('BTC/USDT', '1m', 20)).rejects.toThrow('Unsupported Binance symbol');
    expect(requests).toBe(0);
  });

  it('fails the cycle when held-position market data is missing', async () => {
    const adapter = new BinanceMarketDataAdapter({
      fetch: async (input) => {
        const url = String(input);
        if (url.includes('/ticker/24hr')) return jsonResponse([ticker('BTCUSDT', 1_000_000)]);
        if (url.includes('symbol=HELDUSDT')) return new Response('unavailable', { status: 503 });
        return jsonResponse(klineRows());
      },
    });

    await expect(
      adapter.scanMarkets({ universe: 'auto', lookbackMinutes: 5, includeSymbols: ['HELDUSDT'] }),
    ).rejects.toThrow('Held-position market data unavailable: HELDUSDT.');
  });
});

const ticker = (symbol: string, quoteVolume: number) => ({
  symbol,
  openPrice: '100',
  lastPrice: '101',
  quoteVolume: String(quoteVolume),
});

const klineRows = () => [
  [1_723_276_800_000, '100', '102', '99', '101', '10'],
  [1_723_276_860_000, '101', '103', '100', '102', '12'],
];

const jsonResponse = (value: unknown) =>
  new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } });
