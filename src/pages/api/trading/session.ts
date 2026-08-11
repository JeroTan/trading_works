import type { APIRoute } from 'astro';
import { z } from 'zod';

import { getTradingRuntime } from '@/server/bootstrap/trading-runtime';
import { errorMessage, json, problem } from '@/server/http/responses';
import { toTradingSnapshotContract } from '@/server/http/trading-mappers';
import { LOSS_LIMIT_MAX_PERCENT, LOSS_LIMIT_MIN_PERCENT } from '@/shared/domain/loss-limit';

const configurationSchema = z
  .object({
    lossLimitPercent: z.number().min(LOSS_LIMIT_MIN_PERCENT).max(LOSS_LIMIT_MAX_PERCENT).optional(),
    autoUniverse: z.boolean().optional(),
    watchlist: z.array(z.string().trim().regex(/^[A-Za-z0-9]{1,16}USDT$/i)).max(20).optional(),
    payoutDestination: z.enum(['binance', 'maya', 'gcash', 'card']).optional(),
    positionSizingMode: z.enum(['fixed', 'dynamic']).optional(),
    orderSize: z.number().min(10).max(100_000).optional(),
    momentumTriggerPercent: z.number().min(0.1).max(100).optional(),
    lookbackMinutes: z.number().int().min(1).max(60).optional(),
    recheckInterval: z.number().int().min(1).max(60).optional(),
    stopLossPercent: z.number().min(0.1).max(50).optional(),
    takeProfitPercent: z.number().min(0.1).max(200).optional(),
    trailingStopEnabled: z.boolean().optional(),
    trailingStopPercent: z.number().min(0.1).max(50).optional(),
    trailingTakeProfitStepPercent: z.number().min(0.1).max(50).optional(),
    maxOpenPositions: z.number().int().min(1).max(10).optional(),
  })
  .strict();

export const GET: APIRoute = async () => {
  try {
    const runtime = getTradingRuntime();
    const account = await runtime.accountObservation?.observe() ?? null;
    return json(toTradingSnapshotContract(runtime.engine.snapshot(), account));
  } catch (error) {
    return problem(errorMessage(error), 500);
  }
};

export const PATCH: APIRoute = async ({ request }) => {
  try {
    const parsed = configurationSchema.safeParse(await request.json());
    if (!parsed.success) return problem(parsed.error.issues[0]?.message ?? 'Invalid trading configuration.');
    const runtime = getTradingRuntime();
    const snapshot = runtime.engine.configure(parsed.data);
    const account = await runtime.accountObservation?.observe() ?? null;
    return json(toTradingSnapshotContract(snapshot, account));
  } catch (error) {
    return problem(errorMessage(error));
  }
};
