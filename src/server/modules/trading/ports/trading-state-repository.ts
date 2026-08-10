import type {
  ExecutionMode,
  Position,
  TradingActivity,
  TradingConfiguration,
  TradingStatus,
} from '../domain/trading-session';

export interface PersistedTradingState {
  version: 1;
  executionMode: ExecutionMode;
  status: TradingStatus;
  cashBalance: number;
  startingEquity: number;
  realizedPnl: number;
  positions: Position[];
  configuration: TradingConfiguration;
  activity: TradingActivity[];
  startedAt: string | null;
  lastScanAt: string | null;
  haltReason: string | null;
  volatilityCooldowns: Array<{ symbol: string; expiresAtMs: number }>;
}

export interface TradingStateRepository {
  loadTradingState(executionMode: ExecutionMode): PersistedTradingState | null;
  saveTradingState(state: PersistedTradingState): void;
}
