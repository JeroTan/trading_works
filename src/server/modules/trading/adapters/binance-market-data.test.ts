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
});
