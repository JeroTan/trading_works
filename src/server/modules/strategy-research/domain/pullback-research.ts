export const PULLBACK_STRATEGY_VERSION = 'trend-pullback-v1' as const;
export const PULLBACK_VARIANTS = ['basic', 'activity'] as const;

export type PullbackVariant = (typeof PULLBACK_VARIANTS)[number];
export type MarketDirection = 'up' | 'sideways' | 'down' | 'unknown';
export type PullbackDecisionReason =
  | 'possible_test_buy'
  | 'market_falling'
  | 'dip_not_large_enough'
  | 'recovery_not_started'
  | 'activity_too_low'
  | 'opportunity_expired'
  | 'test_still_open'
  | 'not_enough_history'
  | 'data_unavailable'
  | 'observation_resumed';
export type PullbackExitReason = 'safety_stop' | 'strong_recovery' | 'time_limit';

export interface PullbackResearchCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface PullbackDecision {
  strategyVersion: typeof PULLBACK_STRATEGY_VERSION;
  symbol: string;
  variant: PullbackVariant;
  candleTime: number;
  evaluatedAt: string;
  direction: MarketDirection;
  reason: PullbackDecisionReason;
}

export interface PullbackReasonSummary {
  reason: Exclude<PullbackDecisionReason, 'possible_test_buy'>;
  count: number;
}

export interface PullbackSignal {
  id: string;
  strategyVersion: typeof PULLBACK_STRATEGY_VERSION;
  symbol: string;
  variant: PullbackVariant;
  direction: Exclude<MarketDirection, 'down' | 'unknown'>;
  status: 'open' | 'finished';
  armedAt: string;
  confirmedAt: string;
  entryAt: string;
  entryPrice: number;
  stopPrice: number;
  costBps: number;
  exitAt: string | null;
  exitPrice: number | null;
  exitReason: PullbackExitReason | null;
  grossReturnPercent: number | null;
  netReturnPercent: number | null;
  bestPointPercent: number;
  worstPointPercent: number;
  forwardNetReturnPercent: {
    oneHour: number | null;
    fourHours: number | null;
    twelveHours: number | null;
  };
}

export interface PullbackResearchState {
  version: 1;
  enabled: boolean;
  observationStartedAt: string | null;
  completedObservationSlots: number;
  lastObservedCandleTime: number | null;
  lastEvaluationAt: string | null;
  lastError: string | null;
}

export interface PullbackVariantMetrics {
  variant: PullbackVariant;
  finishedTests: number;
  openTests: number;
  averageNetReturnPercent: number;
  profitablePercent: number;
  worstNetReturnPercent: number;
  averageBestPointPercent: number;
  averageWorstPointPercent: number;
  observedDays: number;
  qualifyingCoins: number;
  medianCoinAveragePercent: number;
  enoughResultsForReview: boolean;
}

export interface PullbackResearchSnapshot {
  enabled: boolean;
  mode: 'observation-only';
  strategyVersion: typeof PULLBACK_STRATEGY_VERSION;
  contextInterval: '1h';
  entryInterval: '15m';
  costBps: number;
  lastEvaluationAt: string | null;
  lastError: string | null;
  variants: Record<PullbackVariant, PullbackVariantMetrics>;
  recentTests: PullbackSignal[];
  blockedReasonSummaries: PullbackReasonSummary[];
  latestDecisions: PullbackDecision[];
}

export interface PullbackSetupEvaluation {
  direction: MarketDirection;
  candleTime: number;
  armedCandle: PullbackResearchCandle | null;
  confirmationCandle: PullbackResearchCandle | null;
  stopPrice: number | null;
  decisions: Record<PullbackVariant, PullbackDecisionReason>;
}
