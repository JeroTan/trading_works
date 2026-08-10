import type { TradingSnapshot as TradingSnapshotContract } from '@/contracts/trading';
import type { AccountObservationState } from '@/server/modules/trading/application/account-observation-service';
import type { TradingSnapshot as DomainTradingSnapshot } from '@/server/modules/trading/domain/trading-session';

export function toTradingSnapshotContract(
  snapshot: DomainTradingSnapshot,
  account: AccountObservationState | null = null,
): TradingSnapshotContract {
  return {
    status: snapshot.status,
    executionMode: snapshot.executionMode,
    account: account?.status === 'connected'
      ? { ...account, safeguards: { ...account.safeguards } }
      : account ? { ...account } : null,
    cashBalance: snapshot.cashBalance,
    equity: snapshot.equity,
    startingEquity: snapshot.startingEquity,
    realizedPnl: snapshot.realizedPnl,
    returnPercent: snapshot.returnPercent,
    positions: snapshot.positions.map((position) => ({ ...position })),
    configuration: { ...snapshot.configuration, watchlist: [...snapshot.configuration.watchlist] },
    latestQuotes: snapshot.latestQuotes.map((quote) => ({ ...quote })),
    activity: snapshot.activity.map((activity) => ({ ...activity })),
    startedAt: snapshot.startedAt,
    lastScanAt: snapshot.lastScanAt,
    haltReason: snapshot.haltReason,
  };
}
