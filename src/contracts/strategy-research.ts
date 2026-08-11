export type PullbackTestVersion = 'basic' | 'activity';
export type PullbackMarketDirection = 'up' | 'sideways' | 'down' | 'unknown';
export type PullbackTestReason =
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
export type PullbackTestExitReason = 'safety_stop' | 'strong_recovery' | 'time_limit';

export interface PullbackTestResult {
  id: string;
  strategyVersion: 'trend-pullback-v1';
  symbol: string;
  variant: PullbackTestVersion;
  direction: 'up' | 'sideways';
  status: 'open' | 'finished';
  armedAt: string;
  confirmedAt: string;
  entryAt: string;
  entryPrice: number;
  stopPrice: number;
  costBps: number;
  exitAt: string | null;
  exitPrice: number | null;
  exitReason: PullbackTestExitReason | null;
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

export interface PullbackTestDecision {
  strategyVersion: 'trend-pullback-v1';
  symbol: string;
  variant: PullbackTestVersion;
  candleTime: number;
  evaluatedAt: string;
  direction: PullbackMarketDirection;
  reason: PullbackTestReason;
}

export interface PullbackBlockedReasonSummary {
  reason: Exclude<PullbackTestReason, 'possible_test_buy'>;
  count: number;
}

export interface PullbackTestMetrics {
  variant: PullbackTestVersion;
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

export interface PullbackResearchResponse {
  enabled: boolean;
  mode: 'observation-only';
  strategyVersion: 'trend-pullback-v1';
  contextInterval: '1h';
  entryInterval: '15m';
  costBps: number;
  lastEvaluationAt: string | null;
  lastError: string | null;
  variants: Record<PullbackTestVersion, PullbackTestMetrics>;
  recentTests: PullbackTestResult[];
  blockedReasonSummaries: PullbackBlockedReasonSummary[];
  latestDecisions: PullbackTestDecision[];
}
