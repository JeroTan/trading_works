import type { APIRoute } from 'astro';
import { z } from 'zod';

import type { CandleResponse } from '@/contracts/trading';
import { getTradingRuntime } from '@/server/bootstrap/trading-runtime';
import { errorMessage, json, problem } from '@/server/http/responses';

const querySchema = z.object({
  symbol: z.string().trim().regex(/^[A-Za-z0-9]{5,20}$/).default('BTCUSDT'),
  interval: z.enum(['1m', '5m', '15m', '1h']).default('1m'),
  limit: z.coerce.number().int().min(20).max(500).default(180),
});

export const GET: APIRoute = async ({ url }) => {
  try {
    const parsed = querySchema.safeParse(Object.fromEntries(url.searchParams));
    if (!parsed.success) return problem(parsed.error.issues[0]?.message ?? 'Invalid chart query.');
    const candles = await getTradingRuntime().marketData.getCandles(
      parsed.data.symbol,
      parsed.data.interval,
      parsed.data.limit,
    );
    const response: CandleResponse = {
      symbol: parsed.data.symbol.toUpperCase(),
      interval: parsed.data.interval,
      candles: candles.map((candle) => ({ ...candle })),
    };
    return json(response);
  } catch (error) {
    return problem(errorMessage(error), 502);
  }
};
