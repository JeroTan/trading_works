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
      return problem('Automatic trading could not start because this app is read-only. No order was sent. Change server mode only if you intend to use real money.', 409);
    }
    if (parsed.data.action === 'start' && current.status === 'halted' && current.positions.length > 0) {
      return problem('Automatic trading could not start because safety sells are still closing held coins. No new buy was sent. Wait until every held coin is closed, then try again.', 409);
    }
    let account = await runtime.accountObservation?.observe() ?? null;
    if (parsed.data.action === 'start' && current.executionMode === 'mainnet-live') {
      if (!account) return problem('Real Binance money could not be checked. No order was sent. Check API access, then try again.', 409);
      const assessment = assessMainnetLiveStart({
        account,
        entryOrderSize: account.status === 'connected'
          ? calculateEntryOrderSize(current.configuration, account.spotAvailableUsdt)
          : 0,
        freshProcess: current.startedAt === null,
        trackedPositionCount: current.positions.length,
      });
      if (!assessment.ok) return problem(`${plainStartReason(assessment.reason)} No order was sent. Fix this item, then try again.`, 409);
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

function plainStartReason(reason: string) {
  return reason
    .replaceAll('Fresh live runtime', 'App startup')
    .replaceAll('Durable Position count', 'Saved held-coin count')
    .replaceAll('Binance Spot holdings', 'coins in Binance trading wallet')
    .replaceAll('non-USDT Spot assets', 'non-USDT coins in Binance trading wallet')
    .replaceAll('non-USDT Spot asset', 'non-USDT coin in Binance trading wallet')
    .replaceAll('free Spot USDT', 'USDT ready to trade')
    .replaceAll('Spot wallet', 'trading wallet')
    .replaceAll('Spot USDT', 'USDT ready to trade')
    .replaceAll('Spot trading permission', 'trading permission')
    .replaceAll('live Order Amount', 'money for each buy')
    .replaceAll('reconcile holdings', 'match saved held coins with Binance coins')
    .replaceAll('new entries', 'new buys');
}
