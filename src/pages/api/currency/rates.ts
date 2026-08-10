import type { APIRoute } from 'astro';

import { FrankfurterExchangeRateAdapter } from '@/server/modules/money/adapters/frankfurter-exchange-rate';
import { errorMessage, json, problem } from '@/server/http/responses';

const exchangeRates = new FrankfurterExchangeRateAdapter();
let cache: { php: number; asOf: string; expiresAt: number } | null = null;

export const GET: APIRoute = async () => {
  try {
    if (!cache || cache.expiresAt < Date.now()) {
      const result = await exchangeRates.getRate('USD', 'PHP');
      cache = { php: result.rate, asOf: result.asOf, expiresAt: Date.now() + 12 * 60 * 60 * 1_000 };
    }
    return json({ base: 'USDT', rates: { USDT: 1, USD: 1, PHP: cache.php }, asOf: cache.asOf });
  } catch (error) {
    return problem(errorMessage(error), 502);
  }
};
