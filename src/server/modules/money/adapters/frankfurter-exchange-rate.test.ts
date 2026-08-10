import { describe, expect, it } from 'vitest';

import { FrankfurterExchangeRateAdapter } from './frankfurter-exchange-rate';

describe('FrankfurterExchangeRateAdapter', () => {
  it('returns daily reference rate for Display Currency conversion', async () => {
    let requestedUrl = '';
    const adapter = new FrankfurterExchangeRateAdapter({
      fetch: async (input) => {
        requestedUrl = String(input);
        return Response.json({ date: '2026-08-07', base: 'USD', quote: 'PHP', rate: 58.25 });
      },
    });

    await expect(adapter.getRate('usd', 'php')).resolves.toEqual({ rate: 58.25, asOf: '2026-08-07' });
    expect(requestedUrl.endsWith('/rate/USD/PHP')).toBe(true);
  });

  it('reports upstream rate failure without inventing a conversion', async () => {
    const adapter = new FrankfurterExchangeRateAdapter({
      fetch: async () => new Response('unavailable', { status: 503 }),
    });

    await expect(adapter.getRate('USD', 'PHP')).rejects.toThrow('Currency rate failed (503).');
  });
});
