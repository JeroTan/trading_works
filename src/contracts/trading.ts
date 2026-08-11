export type TradingStatus = 'paused' | 'running' | 'halted';
export type ExecutionMode = 'paper' | 'testnet' | 'mainnet-readonly' | 'mainnet-live';
export type PayoutDestination = 'binance' | 'maya' | 'gcash' | 'card';
export type PositionSizingMode = 'fixed' | 'dynamic';
export type CandleInterval = '1m' | '5m' | '15m' | '1h';

export interface AccountSafeguards {
  ipRestricted: boolean;
  readingEnabled: boolean;
  spotTradingEnabled: boolean;
  withdrawalsEnabled: boolean;
  transfersEnabled: boolean;
}

export type AccountObservation =
  | {
      status: 'connected';
      environment: 'binance-mainnet';
      observedAt: string;
      spotUsdt: number;
      spotAvailableUsdt: number;
      fundingUsdt: number;
      totalUsdt: number;
      nonUsdtSpotAssetCount: number;
      safeguards: AccountSafeguards;
      error: null;
    }
  | {
      status: 'unavailable';
      environment: 'binance-mainnet';
      observedAt: null;
      spotUsdt: null;
      spotAvailableUsdt: null;
      fundingUsdt: null;
      totalUsdt: null;
      nonUsdtSpotAssetCount: null;
      safeguards: null;
      error: string;
    };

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
  stopLossThresholdPercent: number;
  takeProfitThresholdPercent: number;
  trailingStopArmed: boolean;
  profitGuardArmed?: boolean;
}

export interface TradingActivity {
  id: string;
  type: 'session_started' | 'session_paused' | 'session_halted' | 'position_opened' | 'position_reduced' | 'position_closed' | 'scan_completed' | 'scan_failed';
  message: string;
  occurredAt: string;
}

export interface TradingSnapshot {
  status: TradingStatus;
  executionMode: ExecutionMode;
  account: AccountObservation | null;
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
