import type { APIRoute } from 'astro';
import { z } from 'zod';

import { getTradingRuntime } from '@/server/bootstrap/trading-runtime';
import { getCompanionRuntime } from '@/server/bootstrap/companion-runtime';
import { errorMessage, json, problem } from '@/server/http/responses';
import { toTradingSnapshotContract } from '@/server/http/trading-mappers';
import { assessMainnetLiveStart } from '@/server/modules/trading/application/mainnet-live-start-policy';
import { calculateEntryOrderSize } from '@/shared/domain/entry-sizing';

const controlSchema = z.object({ action: z.enum(['start', 'pause']) }).strict();

export const POST: APIRoute = async ({ request }) => {
  try {
    const parsed = controlSchema.safeParse(await request.json());
    if (!parsed.success) return problem('Action must be start or pause.');
    const runtime = getTradingRuntime();
    const engine = runtime.engine;
    const current = engine.snapshot();
    if (current.executionMode === 'mainnet-readonly') {
      return problem('Production order execution is locked in mainnet read-only mode.', 409);
    }
    if (parsed.data.action === 'start' && current.status === 'halted' && current.positions.length > 0) {
      return problem('Loss Limit exits are still closing. New session cannot start yet.', 409);
    }
    let account = await runtime.accountObservation?.observe() ?? null;
    if (parsed.data.action === 'start' && current.executionMode === 'mainnet-live') {
      if (!account) return problem('Production Account Observation is unavailable.', 409);
      const assessment = assessMainnetLiveStart({
        account,
        entryOrderSize: account.status === 'connected'
          ? calculateEntryOrderSize(current.configuration, account.spotAvailableUsdt)
          : 0,
        freshProcess: current.startedAt === null,
        trackedPositionCount: current.positions.length,
      });
      if (!assessment.ok) return problem(assessment.reason, 409);
      engine.synchronizeCashBalance(assessment.cashBalance);
    }
    const snapshot = parsed.data.action === 'start' ? await engine.start() : await engine.pause();
    if (parsed.data.action === 'start') getCompanionRuntime().ensureStarted();
    account = await runtime.accountObservation?.observe() ?? null;
    return json(toTradingSnapshotContract(snapshot, account));
  } catch (error) {
    return problem(errorMessage(error), 500);
  }
};
