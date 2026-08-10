import type { APIRoute } from 'astro';
import { z } from 'zod';

import { getTradingRuntime } from '@/server/bootstrap/trading-runtime';
import { getCompanionRuntime } from '@/server/bootstrap/companion-runtime';
import { errorMessage, json, problem } from '@/server/http/responses';
import { toTradingSnapshotContract } from '@/server/http/trading-mappers';

const controlSchema = z.object({ action: z.enum(['start', 'pause']) }).strict();

export const POST: APIRoute = async ({ request }) => {
  try {
    const parsed = controlSchema.safeParse(await request.json());
    if (!parsed.success) return problem('Action must be start or pause.');
    const engine = getTradingRuntime().engine;
    const current = engine.snapshot();
    if (parsed.data.action === 'start' && current.status === 'halted' && current.positions.length > 0) {
      return problem('Loss Limit exits are still closing. New session cannot start yet.', 409);
    }
    const snapshot = parsed.data.action === 'start' ? await engine.start() : await engine.pause();
    if (parsed.data.action === 'start') getCompanionRuntime().ensureStarted();
    return json(toTradingSnapshotContract(snapshot));
  } catch (error) {
    return problem(errorMessage(error), 500);
  }
};
