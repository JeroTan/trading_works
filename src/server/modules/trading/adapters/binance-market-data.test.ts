import { describe, expect, it } from 'vitest';

import { BinanceMarketDataAdapter } from './binance-market-data';

describe('BinanceMarketDataAdapter', () => {
  it('normalizes Binance kline rows for chart callers', async () => {
    const adapter = new BinanceMarketDataAdapter({
      fetch: async () => jsonResponse([
        [1_723_276_800_000, '61000.00', '62000.00', '60500.00', '61800.00', '123.45', 0, '0', 0, '0', '0', '0'],
      ]),
    });

    await expect(adapter.getCandles('btcusdt', '1m', 120)).resolves.toEqual([{
      time: 1_723_276_800,
      open: 61_000,
      high: 62_000,
      low: 60_500,
      close: 61_800,
      volume: 123.45,
    }]);
  });

  it('scans every eligible USDT market in Auto Universe', async () => {
    const adapter = adapterFor([[
      ticker('BTCUPUSDT', 100, 100),
      ticker('USDCUSDT', 100, 99),
      ticker('ETHBTC', 100, 98),
      ...Array.from({ length: 14 }, (_, index) => ticker(`COIN${index}USDT`, 100, 14 - index)),
    ]]);

    const quotes = await adapter.scanMarkets({ universe: 'auto', lookbackMinutes: 5 });

    expect(quotes).toHaveLength(14);
    expect(quotes.map((quote) => quote.symbol)).toEqual(
      Array.from({ length: 14 }, (_, index) => `COIN${index}USDT`),
    );
  });

  it('excludes stablecoin and leveraged-token pairs without rejecting legitimate suffixes', async () => {
    const adapter = adapterFor([[
      ticker('RLUSDUSDT', 1),
      ticker('USTCUSDT', 1),
      ticker('BTCUPUSDT', 1),
      ticker('币安人生USDT', 1),
      ticker('JUPUSDT', 1),
      ticker('BTCUSDT', 1),
    ]]);

    const quotes = await adapter.scanMarkets({ universe: 'auto', lookbackMinutes: 5 });

    expect(quotes.map((quote) => quote.symbol)).toEqual(['JUPUSDT', 'BTCUSDT']);
  });

  it('uses Binance exchange rules to reject halted, non-Spot, and non-MARKET symbols', async () => {
    const tickers = [ticker('BTCUSDT', 100), ticker('ETHUSDT', 100), ticker('SOLUSDT', 100)];
    const adapter = adapterFor([tickers], {
      exchangeSymbols: [
        exchangeSymbol('BTCUSDT'),
        exchangeSymbol('ETHUSDT', { status: 'BREAK' }),
        exchangeSymbol('SOLUSDT', { orderTypes: ['LIMIT'] }),
      ],
    });

    const quotes = await adapter.scanMarkets({ universe: 'auto', lookbackMinutes: 5 });

    expect(quotes.map((quote) => quote.symbol)).toEqual(['BTCUSDT']);
  });

  it('calculates upstream-style signed min/max movement from rolling all-market snapshots', async () => {
    let nowMs = Date.parse('2026-08-10T07:00:00.000Z');
    const adapter = adapterFor([
      [ticker('BTCUSDT', 100), ticker('ETHUSDT', 110)],
      [ticker('BTCUSDT', 110), ticker('ETHUSDT', 100)],
      [ticker('BTCUSDT', 105), ticker('ETHUSDT', 105)],
    ], { now: () => new Date(nowMs) });

    await adapter.scanMarkets({ universe: 'auto', lookbackMinutes: 5 });
    nowMs += 2 * 60_000;
    await adapter.scanMarkets({ universe: 'auto', lookbackMinutes: 5 });
    nowMs += 2 * 60_000;
    const quotes = await adapter.scanMarkets({ universe: 'auto', lookbackMinutes: 5 });

    expect(quotes.find((quote) => quote.symbol === 'BTCUSDT')?.momentumPercent).toBe(10);
    expect(quotes.find((quote) => quote.symbol === 'ETHUSDT')?.momentumPercent).toBe(-10);
  });

  it('warms up safely instead of creating a signal from one observation', async () => {
    const adapter = adapterFor([[ticker('BTCUSDT', 100)]]);

    const quotes = await adapter.scanMarkets({ universe: 'auto', lookbackMinutes: 5 });

    expect(quotes[0]?.momentumPercent).toBe(0);
  });

  it('can bound Auto Universe for callers while retaining held positions first', async () => {
    const adapter = adapterFor([[
      ticker('COIN0USDT', 100, 3),
      ticker('COIN1USDT', 100, 2),
      ticker('COIN2USDT', 100, 1),
      ticker('HELDUSDT', 100, 0),
    ]], { maxAutoMarkets: 2 });

    const quotes = await adapter.scanMarkets({
      universe: 'auto',
      lookbackMinutes: 5,
      includeSymbols: ['HELDUSDT'],
    });

    expect(quotes.map((quote) => quote.symbol)).toEqual(['HELDUSDT', 'COIN0USDT', 'COIN1USDT']);
  });

  it('honors an explicit Watchlist', async () => {
    const adapter = adapterFor([[
      ticker('BTCUSDT', 100),
      ticker('ETHUSDT', 100),
      ticker('SOLUSDT', 100),
    ]]);

    const quotes = await adapter.scanMarkets({ universe: ['SOLUSDT', 'BTCUSDT'], lookbackMinutes: 5 });

    expect(quotes.map((quote) => quote.symbol)).toEqual(['SOLUSDT', 'BTCUSDT']);
  });

  it('fails the cycle when held-position market data is missing', async () => {
    const adapter = adapterFor([[ticker('BTCUSDT', 100)]]);

    await expect(
      adapter.scanMarkets({ universe: 'auto', lookbackMinutes: 5, includeSymbols: ['HELDUSDT'] }),
    ).rejects.toThrow('Held-position market data unavailable: HELDUSDT.');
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
});

function adapterFor(
  scans: MiniTicker[][],
  options: { now?: () => Date; maxAutoMarkets?: number; exchangeSymbols?: ExchangeSymbol[] } = {},
) {
  let index = 0;
  const { exchangeSymbols = uniqueSymbols(scans).map((symbol) => exchangeSymbol(symbol)), ...adapterOptions } = options;
  return new BinanceMarketDataAdapter({
    ...adapterOptions,
    fetch: async (input) => {
      const url = String(input);
      if (url.includes('/exchangeInfo')) return jsonResponse({ symbols: exchangeSymbols });
      if (!url.includes('/ticker/24hr')) throw new Error(`Unexpected request: ${url}`);
      const scan = scans[Math.min(index, scans.length - 1)];
      index += 1;
      return jsonResponse(scan);
    },
  });
}

interface MiniTicker {
  symbol: string;
  openPrice: string;
  lastPrice: string;
  quoteVolume: string;
}

interface ExchangeSymbol {
  symbol: string;
  status: string;
  baseAsset: string;
  quoteAsset: string;
  isSpotTradingAllowed: boolean;
  orderTypes: string[];
}

const ticker = (symbol: string, price: number, quoteVolume = 1_000_000): MiniTicker => ({
  symbol,
  openPrice: String(price * 0.95),
  lastPrice: String(price),
  quoteVolume: String(quoteVolume),
});

const exchangeSymbol = (symbol: string, overrides: Partial<ExchangeSymbol> = {}): ExchangeSymbol => ({
  symbol,
  status: 'TRADING',
  baseAsset: symbol.endsWith('USDT') ? symbol.slice(0, -4) : symbol.slice(0, -3),
  quoteAsset: symbol.endsWith('USDT') ? 'USDT' : symbol.slice(-3),
  isSpotTradingAllowed: true,
  orderTypes: ['MARKET'],
  ...overrides,
});

const uniqueSymbols = (scans: MiniTicker[][]) => [...new Set(scans.flatMap((scan) => scan.map((item) => item.symbol)))];

const jsonResponse = (value: unknown) =>
  new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } });
