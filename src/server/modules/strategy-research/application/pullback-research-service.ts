import {
  PULLBACK_STRATEGY_VERSION,
  PULLBACK_VARIANTS,
  type MarketDirection,
  type PullbackDecision,
  type PullbackResearchSnapshot,
  type PullbackResearchState,
  type PullbackReasonSummary,
  type PullbackResearchCandle,
  type PullbackSignal,
  type PullbackVariant,
  type PullbackVariantMetrics,
} from '../domain/pullback-research';
import {
  classifyMarketDirection,
  completedCandles,
  evaluatePullbackSetup,
  updateSignalFromCandles,
} from '../domain/pullback-policy';
import type { PullbackResearchRepository } from '../ports/pullback-research-repository';
import type { PullbackResearchMarketDataPort } from '../ports/pullback-research-market-data';
import type { PullbackResearchSchedulerPort } from '../ports/pullback-research-scheduler';

const FIFTEEN_MINUTES_MS = 15 * 60_000;
const FIFTEEN_MINUTES_SECONDS = 15 * 60;
const ONE_HOUR_MS = 60 * 60_000;
const ONE_HOUR_SECONDS = 60 * 60;
const CYCLE_INTERVAL_MS = 60_000;
const OBSERVATION_GRACE_MS = 2 * 60_000;
const CANDLE_LIMIT = 200;

interface PullbackResearchDependencies {
  marketData: PullbackResearchMarketDataPort;
  repository: PullbackResearchRepository;
  getUniverse: () => { autoUniverse: boolean; watchlist: string[] };
  costBps: number;
  scheduler?: PullbackResearchSchedulerPort;
  now?: () => Date;
  cycleIntervalMs?: number;
  observationGraceMs?: number;
}

export interface PullbackResearchService {
  ensureStarted(): void;
  setEnabled(enabled: boolean): PullbackResearchSnapshot;
  snapshot(): PullbackResearchSnapshot;
  runCycle(): Promise<PullbackResearchSnapshot>;
  stop(): void;
}

export function createPullbackResearchService(dependencies: PullbackResearchDependencies): PullbackResearchService {
  return new DefaultPullbackResearchService(dependencies);
}

export function createUnavailablePullbackResearchService(costBps: number): PullbackResearchService {
  const emptyMetrics = (variant: PullbackVariant): PullbackVariantMetrics => ({
    variant,
    finishedTests: 0,
    openTests: 0,
    averageNetReturnPercent: 0,
    profitablePercent: 0,
    worstNetReturnPercent: 0,
    averageBestPointPercent: 0,
    averageWorstPointPercent: 0,
    observedDays: 0,
    qualifyingCoins: 0,
    medianCoinAveragePercent: 0,
    enoughResultsForReview: false,
  });
  const snapshot = (): PullbackResearchSnapshot => ({
    enabled: false,
    mode: 'observation-only',
    strategyVersion: PULLBACK_STRATEGY_VERSION,
    contextInterval: '1h',
    entryInterval: '15m',
    costBps: Math.max(0, Math.round(costBps)),
    lastEvaluationAt: null,
    lastError: 'Strategy test could not start. Real trading was not changed. Restart the app to try again.',
    variants: { basic: emptyMetrics('basic'), activity: emptyMetrics('activity') },
    recentTests: [],
    blockedReasonSummaries: [],
    latestDecisions: [],
  });
  return {
    ensureStarted() {},
    setEnabled: () => snapshot(),
    snapshot,
    runCycle: async () => snapshot(),
    stop() {},
  };
}

class DefaultPullbackResearchService implements PullbackResearchService {
  private readonly marketData: PullbackResearchMarketDataPort;
  private readonly repository: PullbackResearchRepository;
  private readonly getUniverse: PullbackResearchDependencies['getUniverse'];
  private readonly costBps: number;
  private readonly scheduler?: PullbackResearchSchedulerPort;
  private readonly now: () => Date;
  private readonly cycleIntervalMs: number;
  private readonly observationGraceMs: number;
  private readonly contextCache = new Map<string, { slot: number; candles: PullbackResearchCandle[] }>();
  private state: PullbackResearchState;
  private cancelSchedule: (() => void) | null = null;
  private activeCycle: Promise<PullbackResearchSnapshot> | null = null;
  private lastCompletedSlot: number | null = null;

  constructor(dependencies: PullbackResearchDependencies) {
    this.marketData = dependencies.marketData;
    this.repository = dependencies.repository;
    this.getUniverse = dependencies.getUniverse;
    this.costBps = Math.max(0, Math.round(dependencies.costBps));
    this.scheduler = dependencies.scheduler;
    this.now = dependencies.now ?? (() => new Date());
    this.cycleIntervalMs = dependencies.cycleIntervalMs ?? CYCLE_INTERVAL_MS;
    this.observationGraceMs = dependencies.observationGraceMs ?? OBSERVATION_GRACE_MS;
    const storedState = this.repository.loadState();
    this.state = storedState
      ? {
          ...storedState,
          observationStartedAt: storedState.observationStartedAt ?? storedState.lastEvaluationAt,
          completedObservationSlots: storedState.completedObservationSlots ?? 0,
          lastObservedCandleTime: storedState.lastObservedCandleTime ?? null,
        }
      : {
          version: 1,
          enabled: true,
          observationStartedAt: null,
          completedObservationSlots: 0,
          lastObservedCandleTime: null,
          lastEvaluationAt: null,
          lastError: null,
        };
    this.repository.saveState(this.state);
  }

  ensureStarted() {
    if (!this.cancelSchedule && this.scheduler) {
      this.cancelSchedule = this.scheduler.every(this.cycleIntervalMs, () => this.runCycle().then(() => undefined, () => undefined));
    }
    void this.runCycle().catch(() => undefined);
  }

  setEnabled(enabled: boolean) {
    this.state = { ...this.state, enabled, lastError: null };
    this.repository.saveState(this.state);
    if (enabled) {
      this.lastCompletedSlot = null;
      void this.runCycle().catch(() => undefined);
    }
    return this.snapshot();
  }

  snapshot(): PullbackResearchSnapshot {
    const signals = this.repository.listSignals();
    const decisions = this.repository.listDecisions();
    const latestDecisions = [...decisions]
      .sort((left, right) => Date.parse(right.evaluatedAt) - Date.parse(left.evaluatedAt))
      .slice(0, 40);
    return {
      enabled: this.state.enabled,
      mode: 'observation-only',
      strategyVersion: PULLBACK_STRATEGY_VERSION,
      contextInterval: '1h',
      entryInterval: '15m',
      costBps: this.costBps,
      lastEvaluationAt: this.state.lastEvaluationAt,
      lastError: this.state.lastError,
      variants: {
        basic: buildMetrics('basic', signals, this.state.completedObservationSlots),
        activity: buildMetrics('activity', signals, this.state.completedObservationSlots),
      },
      recentTests: signals.slice(0, 20).map(cloneSignal),
      blockedReasonSummaries: summarizeBlockedReasons(latestDecisions),
      latestDecisions: latestDecisions.map((decision) => ({ ...decision })),
    };
  }

  runCycle() {
    this.activeCycle ??= this.runCycleInternal().finally(() => {
      this.activeCycle = null;
    });
    return this.activeCycle;
  }

  stop() {
    this.cancelSchedule?.();
    this.cancelSchedule = null;
  }

  private async runCycleInternal() {
    if (!this.state.enabled) return this.snapshot();
    const now = this.now();
    const nowMs = now.getTime();
    const latestSlot = latestClosedCandleOpen(nowMs, FIFTEEN_MINUTES_MS);
    if (this.lastCompletedSlot === latestSlot) return this.snapshot();

    try {
      const signals = this.repository.listSignals();
      const trackedSymbols = signals.filter((signal) => needsMoreCandles(signal, nowMs)).map((signal) => signal.symbol);
      const universe = this.getUniverse();
      const quotes = await this.marketData.scanMarkets({
        universe: universe.autoUniverse ? 'auto' : universe.watchlist,
        lookbackMinutes: 2,
      });
      if (!this.state.enabled) return this.snapshot();
      const entrySymbols = new Set(quotes.map((quote) => quote.symbol));
      const symbols = [...new Set([...entrySymbols, ...trackedSymbols])];
      if (!symbols.length) throw new Error('No markets were available.');

      let completed = 0;
      let failed = 0;
      await mapWithConcurrency(symbols, 4, async (symbol) => {
        if (!this.state.enabled) return;
        try {
          await this.evaluateSymbol(symbol, signals, nowMs, latestSlot, entrySymbols.has(symbol));
          completed += 1;
        } catch {
          failed += 1;
          this.saveUnavailableDecisions(symbol, latestSlot, now);
        }
      });
      if (!this.state.enabled) return this.snapshot();
      if (completed === 0) throw new Error('No market checks completed.');

      this.state = {
        ...this.state,
        observationStartedAt: this.state.observationStartedAt ?? now.toISOString(),
        completedObservationSlots: this.state.lastObservedCandleTime === Math.floor(latestSlot / 1_000)
          ? this.state.completedObservationSlots
          : this.state.completedObservationSlots + 1,
        lastObservedCandleTime: Math.floor(latestSlot / 1_000),
        lastEvaluationAt: now.toISOString(),
        lastError: failed
          ? 'Some coins could not be checked. Real trading was not changed. The strategy test will try again.'
          : null,
      };
      this.repository.saveState(this.state);
      this.lastCompletedSlot = latestSlot;
    } catch {
      this.state = {
        ...this.state,
        lastError: 'Could not check Binance for the strategy test. Real trading was not changed. The app will try again automatically.',
      };
      this.repository.saveState(this.state);
    }
    return this.snapshot();
  }

  private async evaluateSymbol(
    symbol: string,
    cycleSignals: PullbackSignal[],
    nowMs: number,
    latestSlot: number,
    entryEligible: boolean,
  ) {
    const rawEntryCandles = await this.marketData.getCandles(symbol, '15m', CANDLE_LIMIT);
    const entryCandles = completedCandles(rawEntryCandles, FIFTEEN_MINUTES_SECONDS, nowMs);
    const contextCandles = await this.getContextCandles(symbol, nowMs);
    if (!this.state.enabled) return;
    const direction = classifyMarketDirection(contextCandles);

    const symbolSignals = cycleSignals.filter((signal) => signal.symbol === symbol);
    for (const signal of symbolSignals.filter((item) => needsMoreCandles(item, nowMs))) {
      const updated = updateSignalFromCandles(signal, entryCandles);
      if (JSON.stringify(updated) !== JSON.stringify(signal)) this.repository.saveSignal(updated);
    }
    if (!entryEligible) return;

    const latestSignals = this.repository.listSignals().filter((signal) => signal.symbol === symbol);
    const evaluation = evaluatePullbackSetup(entryCandles, direction);
    const withinLiveWindow = nowMs - (latestSlot + FIFTEEN_MINUTES_MS) <= this.observationGraceMs;
    const nextCandle = rawEntryCandles.find(
      (candle) => candle.time === (evaluation.confirmationCandle?.time ?? -FIFTEEN_MINUTES_SECONDS) + FIFTEEN_MINUTES_SECONDS,
    );

    for (const variant of PULLBACK_VARIANTS) {
      let reason = evaluation.decisions[variant];
      if (latestSignals.some((signal) => signal.variant === variant && signal.status === 'open')) {
        reason = 'test_still_open';
      } else if (reason === 'possible_test_buy' && !withinLiveWindow) {
        reason = 'observation_resumed';
      } else if (reason === 'possible_test_buy' && (!nextCandle || evaluation.stopPrice === null)) {
        reason = 'data_unavailable';
      } else if (reason === 'possible_test_buy' && nextCandle && evaluation.stopPrice !== null) {
        if (nextCandle.open <= evaluation.stopPrice) {
          reason = 'opportunity_expired';
        } else if (direction === 'up' || direction === 'sideways') {
          const signal = createSignal({
            symbol,
            variant,
            direction,
            entryCandle: nextCandle,
            armedCandle: evaluation.armedCandle!,
            confirmationCandle: evaluation.confirmationCandle!,
            stopPrice: evaluation.stopPrice,
            costBps: this.costBps,
          });
          if (!latestSignals.some((existing) => existing.id === signal.id)) {
            this.repository.saveSignal(signal);
            latestSignals.push(signal);
          }
        }
      }
      this.repository.saveDecision({
        strategyVersion: PULLBACK_STRATEGY_VERSION,
        symbol,
        variant,
        candleTime: evaluation.candleTime || Math.floor(latestSlot / 1_000),
        evaluatedAt: this.now().toISOString(),
        direction,
        reason,
      });
    }
  }

  private async getContextCandles(symbol: string, nowMs: number) {
    const slot = latestClosedCandleOpen(nowMs, ONE_HOUR_MS);
    const cached = this.contextCache.get(symbol);
    if (cached?.slot === slot) return cached.candles;
    const candles = completedCandles(
      await this.marketData.getCandles(symbol, '1h', CANDLE_LIMIT),
      ONE_HOUR_SECONDS,
      nowMs,
    );
    this.contextCache.set(symbol, { slot, candles });
    return candles;
  }

  private saveUnavailableDecisions(symbol: string, latestSlot: number, now: Date) {
    for (const variant of PULLBACK_VARIANTS) {
      const decision: PullbackDecision = {
        strategyVersion: PULLBACK_STRATEGY_VERSION,
        symbol,
        variant,
        candleTime: Math.floor(latestSlot / 1_000),
        evaluatedAt: now.toISOString(),
        direction: 'unknown',
        reason: 'data_unavailable',
      };
      this.repository.saveDecision(decision);
    }
  }
}

function createSignal(input: {
  symbol: string;
  variant: PullbackVariant;
  direction: Exclude<MarketDirection, 'down' | 'unknown'>;
  entryCandle: PullbackResearchCandle;
  armedCandle: PullbackResearchCandle;
  confirmationCandle: PullbackResearchCandle;
  stopPrice: number;
  costBps: number;
}): PullbackSignal {
  return {
    id: `${PULLBACK_STRATEGY_VERSION}:${input.variant}:${input.symbol}:${input.confirmationCandle.time}`,
    strategyVersion: PULLBACK_STRATEGY_VERSION,
    symbol: input.symbol,
    variant: input.variant,
    direction: input.direction,
    status: 'open',
    armedAt: candleCloseTime(input.armedCandle),
    confirmedAt: candleCloseTime(input.confirmationCandle),
    entryAt: new Date(input.entryCandle.time * 1_000).toISOString(),
    entryPrice: input.entryCandle.open,
    stopPrice: input.stopPrice,
    costBps: input.costBps,
    exitAt: null,
    exitPrice: null,
    exitReason: null,
    grossReturnPercent: null,
    netReturnPercent: null,
    bestPointPercent: 0,
    worstPointPercent: 0,
    forwardNetReturnPercent: { oneHour: null, fourHours: null, twelveHours: null },
  };
}

function buildMetrics(
  variant: PullbackVariant,
  signals: PullbackSignal[],
  completedObservationSlots: number,
): PullbackVariantMetrics {
  const matching = signals.filter((signal) => signal.variant === variant);
  const finished = matching.filter(
    (signal): signal is PullbackSignal & { netReturnPercent: number } => signal.status === 'finished' && signal.netReturnPercent !== null,
  );
  const returns = finished.map((signal) => signal.netReturnPercent);
  const observedDays = Math.max(0, completedObservationSlots) / 96;
  const perCoin = new Map<string, number[]>();
  for (const signal of finished) {
    const values = perCoin.get(signal.symbol) ?? [];
    values.push(signal.netReturnPercent);
    perCoin.set(signal.symbol, values);
  }
  const qualifyingAverages = [...perCoin.values()]
    .filter((values) => values.length >= 10)
    .map(average);
  const averageNetReturnPercent = average(returns);
  const medianCoinAveragePercent = median(qualifyingAverages);
  return {
    variant,
    finishedTests: finished.length,
    openTests: matching.filter((signal) => signal.status === 'open').length,
    averageNetReturnPercent,
    profitablePercent: finished.length
      ? finished.filter((signal) => signal.netReturnPercent > 0).length / finished.length * 100
      : 0,
    worstNetReturnPercent: returns.length ? Math.min(...returns) : 0,
    averageBestPointPercent: average(finished.map((signal) => signal.bestPointPercent)),
    averageWorstPointPercent: average(finished.map((signal) => signal.worstPointPercent)),
    observedDays,
    qualifyingCoins: qualifyingAverages.length,
    medianCoinAveragePercent,
    enoughResultsForReview: observedDays >= 30
      && finished.length >= 100
      && qualifyingAverages.length >= 5
      && averageNetReturnPercent > 0
      && medianCoinAveragePercent > 0,
  };
}

function needsMoreCandles(signal: PullbackSignal, nowMs: number) {
  if (signal.status === 'open') return true;
  return signal.forwardNetReturnPercent.twelveHours === null
    && nowMs - Date.parse(signal.entryAt) <= 48 * ONE_HOUR_MS;
}

function latestClosedCandleOpen(nowMs: number, intervalMs: number) {
  return Math.floor(nowMs / intervalMs) * intervalMs - intervalMs;
}

function candleCloseTime(candle: PullbackResearchCandle) {
  return new Date((candle.time + FIFTEEN_MINUTES_SECONDS) * 1_000).toISOString();
}

async function mapWithConcurrency<T>(items: T[], concurrency: number, task: (item: T) => Promise<void>) {
  let index = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (index < items.length) {
      const item = items[index];
      index += 1;
      if (item !== undefined) await task(item);
    }
  });
  await Promise.all(workers);
}

function cloneSignal(signal: PullbackSignal): PullbackSignal {
  return { ...signal, forwardNetReturnPercent: { ...signal.forwardNetReturnPercent } };
}

function summarizeBlockedReasons(decisions: PullbackDecision[]): PullbackReasonSummary[] {
  const counts = new Map<PullbackReasonSummary['reason'], number>();
  for (const decision of decisions) {
    if (decision.reason === 'possible_test_buy') continue;
    counts.set(decision.reason, (counts.get(decision.reason) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((left, right) => right.count - left.count || left.reason.localeCompare(right.reason));
}

function average(values: number[]) {
  return values.length ? values.reduce((total, value) => total + value, 0) / values.length : 0;
}

function median(values: number[]) {
  if (!values.length) return 0;
  const ordered = [...values].sort((left, right) => left - right);
  const middle = Math.floor(ordered.length / 2);
  return ordered.length % 2
    ? ordered[middle] ?? 0
    : ((ordered[middle - 1] ?? 0) + (ordered[middle] ?? 0)) / 2;
}
