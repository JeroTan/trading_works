import type { MarketQuote } from './market';
import type { PayoutDestination } from '../../../shared/domain/payout-destination';

export type { PayoutDestination } from '../../../shared/domain/payout-destination';

export type TradingStatus = 'paused' | 'running' | 'halted';
export type ExecutionMode = 'paper' | 'testnet' | 'mainnet-readonly' | 'mainnet-live';
export type PositionSizingMode = 'fixed' | 'dynamic';

export interface TradingConfiguration {
  lossLimitPercent: number;
  autoUniverse: boolean;
  watchlist: string[];
  payoutDestination: PayoutDestination;
  positionSizingMode: PositionSizingMode;
  orderSize: number;
  momentumTriggerPercent: number;
  lookbackMinutes: number;
  recheckInterval: number;
  stopLossPercent: number;
  takeProfitPercent: number;
  trailingStopEnabled: boolean;
  trailingStopPercent: number;
  trailingTakeProfitStepPercent: number;
  maxOpenPositions: number;
}

export interface Position {
  symbol: string;
  entryPrice: number;
  currentPrice: number;
  baseQuantity: number;
  quoteAmount: number;
  openedAt: string;
  unrealizedPnl: number;
  unrealizedPnlPercent: number;
  stopLossThresholdPercent: number;
  takeProfitThresholdPercent: number;
  trailingStopArmed: boolean;
  profitGuardArmed?: boolean;
}

export interface TradingActivity {
  id: string;
  type:
    | 'session_started'
    | 'session_paused'
    | 'session_halted'
    | 'position_opened'
    | 'position_reduced'
    | 'position_closed'
    | 'scan_completed'
    | 'scan_failed';
  message: string;
  occurredAt: string;
}

export interface TradingSnapshot {
  status: TradingStatus;
  executionMode: ExecutionMode;
  cashBalance: number;
  equity: number;
  startingEquity: number;
  realizedPnl: number;
  returnPercent: number;
  positions: Position[];
  configuration: TradingConfiguration;
  latestQuotes: MarketQuote[];
  activity: TradingActivity[];
  startedAt: string | null;
  lastScanAt: string | null;
  haltReason: string | null;
}

export const defaultTradingConfiguration: TradingConfiguration = {
  lossLimitPercent: 5,
  autoUniverse: true,
  watchlist: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'],
  payoutDestination: 'binance',
  positionSizingMode: 'fixed',
  orderSize: 100,
  momentumTriggerPercent: 3,
  lookbackMinutes: 2,
  recheckInterval: 10,
  stopLossPercent: 3,
  takeProfitPercent: 6,
  trailingStopEnabled: true,
  trailingStopPercent: 0.4,
  trailingTakeProfitStepPercent: 0.1,
  maxOpenPositions: 3,
};
