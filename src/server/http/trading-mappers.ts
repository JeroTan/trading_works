import type { TradingSnapshot as TradingSnapshotContract } from '@/contracts/trading';
import type { TradingSnapshot as DomainTradingSnapshot } from '@/server/modules/trading/domain/trading-session';

export function toTradingSnapshotContract(snapshot: DomainTradingSnapshot): TradingSnapshotContract {
  return {
    status: snapshot.status,
    executionMode: snapshot.executionMode,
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
