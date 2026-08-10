export type TradingStatus = 'paused' | 'running' | 'halted';
export type ExecutionMode = 'paper' | 'testnet';
export type PayoutDestination = 'binance' | 'maya' | 'gcash' | 'card';
export type CandleInterval = '1m' | '5m' | '15m' | '1h';

export interface TradingConfiguration {
  lossLimitPercent: number;
  autoUniverse: boolean;
  watchlist: string[];
  payoutDestination: PayoutDestination;
  orderSize: number;
  momentumTriggerPercent: number;
  lookbackMinutes: number;
  stopLossPercent: number;
  takeProfitPercent: number;
  maxOpenPositions: number;
}

export interface MarketQuote {
  symbol: string;
  price: number;
  momentumPercent: number;
  change24hPercent: number;
  quoteVolume: number;
  observedAt: string;
}

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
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
}

export interface TradingActivity {
  id: string;
  type: 'session_started' | 'session_paused' | 'session_halted' | 'position_opened' | 'position_closed' | 'scan_completed' | 'scan_failed';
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

export interface CandleResponse {
  symbol: string;
  interval: CandleInterval;
  candles: Candle[];
}

export interface MarketWatchResponse {
  quotes: MarketQuote[];
}
