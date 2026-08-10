import type { APIRoute } from 'astro';
import { z } from 'zod';

import type { MarketWatchResponse } from '@/contracts/trading';
import { getTradingRuntime } from '@/server/bootstrap/trading-runtime';
import { errorMessage, json, problem } from '@/server/http/responses';

const querySchema = z.object({
  symbols: z.string().optional(),
  lookback: z.coerce.number().int().min(1).max(60).default(5),
});

export const GET: APIRoute = async ({ url }) => {
  try {
    const parsed = querySchema.safeParse(Object.fromEntries(url.searchParams));
    if (!parsed.success) return problem(parsed.error.issues[0]?.message ?? 'Invalid watch query.');
    const symbols = parsed.data.symbols
      ?.split(',')
      .map((symbol) => symbol.trim().toUpperCase())
      .filter(Boolean);
    const quotes = await getTradingRuntime().marketData.scanMarkets({
      universe: symbols?.length ? symbols : 'auto',
      lookbackMinutes: parsed.data.lookback,
    });
    const response: MarketWatchResponse = { quotes: quotes.map((quote) => ({ ...quote })) };
    return json(response);
  } catch (error) {
    return problem(errorMessage(error), 502);
  }
};
