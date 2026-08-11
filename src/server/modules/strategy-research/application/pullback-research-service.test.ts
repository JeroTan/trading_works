import { describe, expect, it } from 'vitest';

import type {
  PullbackDecision,
  PullbackResearchCandle as Candle,
  PullbackResearchState,
  PullbackSignal,
} from '../domain/pullback-research';
import { PULLBACK_STRATEGY_VERSION } from '../domain/pullback-research';
import type {
  PullbackResearchMarketDataPort as MarketDataPort,
  PullbackResearchMarketQuote as MarketQuote,
  PullbackResearchMarketScanRequest as MarketScanRequest,
} from '../ports/pullback-research-market-data';
import type { PullbackResearchRepository } from '../ports/pullback-research-repository';
import type { PullbackResearchSchedulerPort } from '../ports/pullback-research-scheduler';
import { createPullbackResearchService, createUnavailablePullbackResearchService } from './pullback-research-service';

describe('PullbackResearchService', () => {
  it('starts enabled but never lets a research data failure affect trading', async () => {
    const marketData = new FailingMarketData();
    const service = createPullbackResearchService({
      marketData,
      repository: new MemoryRepository(),
      getUniverse: () => ({ autoUniverse: true, watchlist: [] }),
      costBps: 30,
      now: () => new Date('2026-08-10T12:01:00.000Z'),
    });

    const snapshot = await service.runCycle();

    expect(snapshot.enabled).toBe(true);
    expect(snapshot.lastError).toContain('Real trading was not changed');
    expect(marketData.executionCalls).toBe(0);
  });

  it('creates both test versions from a live completed-candle recovery', async () => {
    const confirmationOpenMs = Date.parse('2026-08-10T12:00:00.000Z');
    const now = new Date(confirmationOpenMs + 16 * 60_000);
    const marketData = new SetupMarketData(confirmationOpenMs);
    const repository = new MemoryRepository();
    const service = createPullbackResearchService({
      marketData,
      repository,
      getUniverse: () => ({ autoUniverse: true, watchlist: [] }),
      costBps: 30,
      now: () => now,
      observationGraceMs: 2 * 60_000,
    });

    const snapshot = await service.runCycle();

    expect(snapshot.recentTests).toHaveLength(2);
    expect(snapshot.recentTests.map((test) => test.variant).sort()).toEqual(['activity', 'basic']);
    expect(snapshot.recentTests.every((test) => test.status === 'open')).toBe(true);
    expect(snapshot.recentTests.every((test) => test.entryPrice === 93)).toBe(true);
    expect(marketData.lastScan?.universe).toBe('auto');
    expect(repository.loadState()?.observationStartedAt).toBe(now.toISOString());
    expect(repository.loadState()?.completedObservationSlots).toBe(1);

    const restarted = createPullbackResearchService({
      marketData: new SetupMarketData(confirmationOpenMs),
      repository,
      getUniverse: () => ({ autoUniverse: true, watchlist: [] }),
      costBps: 30,
      now: () => now,
    });
    await restarted.runCycle();
    expect(repository.loadState()?.completedObservationSlots).toBe(1);
  });

  it('stores Off and makes no market requests while disabled', async () => {
    const marketData = new FailingMarketData();
    const repository = new MemoryRepository();
    const service = createPullbackResearchService({
      marketData,
      repository,
      getUniverse: () => ({ autoUniverse: false, watchlist: ['BTCUSDT'] }),
      costBps: 30,
    });

    service.setEnabled(false);
    await service.runCycle();

    expect(repository.loadState()?.enabled).toBe(false);
    expect(marketData.scanCalls).toBe(0);

    const restarted = createPullbackResearchService({
      marketData,
      repository,
      getUniverse: () => ({ autoUniverse: true, watchlist: [] }),
      costBps: 30,
    });
    await restarted.runCycle();
    expect(restarted.snapshot().enabled).toBe(false);
    expect(marketData.scanCalls).toBe(0);
  });

  it('does not invent a test buy after the live observation window has passed', async () => {
    const confirmationOpenMs = Date.parse('2026-08-10T12:00:00.000Z');
    const repository = new MemoryRepository();
    const service = createPullbackResearchService({
      marketData: new SetupMarketData(confirmationOpenMs),
      repository,
      getUniverse: () => ({ autoUniverse: true, watchlist: [] }),
      costBps: 30,
      now: () => new Date(confirmationOpenMs + 20 * 60_000),
      observationGraceMs: 2 * 60_000,
    });

    const snapshot = await service.runCycle();

    expect(snapshot.recentTests).toHaveLength(0);
    expect(snapshot.latestDecisions.map((decision) => decision.reason)).toEqual([
      'observation_resumed',
      'observation_resumed',
    ]);
  });

  it('stops an in-flight check cleanly when the user turns the test Off', async () => {
    const marketData = new PausingMarketData();
    const repository = new MemoryRepository();
    const service = createPullbackResearchService({
      marketData,
      repository,
      getUniverse: () => ({ autoUniverse: true, watchlist: [] }),
      costBps: 30,
      now: () => new Date('2026-08-10T12:16:00.000Z'),
    });

    const cycle = service.runCycle();
    await marketData.started;
    service.setEnabled(false);
    marketData.release();
    const snapshot = await cycle;

    expect(snapshot.enabled).toBe(false);
    expect(snapshot.lastError).toBeNull();
    expect(snapshot.recentTests).toHaveLength(0);
    expect(snapshot.latestDecisions).toHaveLength(0);
    expect(marketData.candleCalls).toBe(0);
  });

  it('allows human review only after every requested evidence gate passes', () => {
    const now = new Date('2026-08-10T12:00:00.000Z');
    const repository = new MemoryRepository();
    const symbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT'];
    repository.state = {
      version: 1,
      enabled: true,
      observationStartedAt: new Date(now.getTime() - 31 * 86_400_000).toISOString(),
      completedObservationSlots: 30 * 96,
      lastObservedCandleTime: Math.floor((now.getTime() - 15 * 60_000) / 1_000),
      lastEvaluationAt: new Date(now.getTime() - 60_000).toISOString(),
      lastError: null,
    };
    repository.signals = Array.from({ length: 100 }, (_, index) => finishedSignal({
      index,
      symbol: symbols[index % symbols.length]!,
      confirmedAt: new Date(now.getTime() - 31 * 86_400_000 + index * 60_000).toISOString(),
      netReturnPercent: index === 0 ? -0.5 : 0.5,
    }));
    const service = createPullbackResearchService({
      marketData: new FailingMarketData(),
      repository,
      getUniverse: () => ({ autoUniverse: true, watchlist: [] }),
      costBps: 30,
      now: () => now,
    });

    const metrics = service.snapshot().variants.basic;

    expect(metrics.finishedTests).toBe(100);
    expect(metrics.qualifyingCoins).toBe(5);
    expect(metrics.observedDays).toBe(30);
    expect(metrics.averageNetReturnPercent).toBeGreaterThan(0);
    expect(metrics.medianCoinAveragePercent).toBeGreaterThan(0);
    expect(metrics.enoughResultsForReview).toBe(true);
  });

  it('finishes old tests without creating a new test outside the current coin list', async () => {
    const confirmationOpenMs = Date.parse('2026-08-10T12:00:00.000Z');
    const repository = new MemoryRepository();
    const oldResult = finishedSignal({
      index: 1,
      symbol: 'BTCUSDT',
      confirmedAt: '2026-08-10T11:00:00.000Z',
      netReturnPercent: 0.5,
    });
    oldResult.forwardNetReturnPercent.twelveHours = null;
    repository.signals = [oldResult];
    const marketData = new SetupMarketData(confirmationOpenMs, 'ETHUSDT');
    const service = createPullbackResearchService({
      marketData,
      repository,
      getUniverse: () => ({ autoUniverse: false, watchlist: ['ETHUSDT'] }),
      costBps: 30,
      now: () => new Date(confirmationOpenMs + 16 * 60_000),
    });

    await service.runCycle();

    expect(repository.signals.filter((signal) => signal.symbol === 'BTCUSDT')).toHaveLength(1);
    expect(repository.decisions.every((decision) => decision.symbol === 'ETHUSDT')).toBe(true);
    expect(marketData.lastScan?.universe).toEqual(['ETHUSDT']);
  });

  it('returns a safe unavailable snapshot when research startup fails', async () => {
    const service = createUnavailablePullbackResearchService(30);

    expect((await service.runCycle()).enabled).toBe(false);
    expect(service.snapshot().lastError).toContain('Real trading was not changed');
  });

  it('owns its background schedule and can stop it without touching trading', () => {
    const scheduler = new MemoryScheduler();
    const service = createPullbackResearchService({
      marketData: new FailingMarketData(),
      repository: new MemoryRepository(),
      getUniverse: () => ({ autoUniverse: true, watchlist: [] }),
      costBps: 30,
      scheduler,
    });

    service.ensureStarted();

    expect(scheduler.intervalMs).toBe(60_000);
    service.stop();
    expect(scheduler.cancelled).toBe(true);
  });
});

class MemoryRepository implements PullbackResearchRepository {
  state: PullbackResearchState | null = null;
  signals: PullbackSignal[] = [];
  decisions: PullbackDecision[] = [];

  loadState() { return this.state ? { ...this.state } : null; }
  saveState(state: PullbackResearchState) { this.state = { ...state }; }
  listSignals() { return this.signals.map((signal) => ({ ...signal, forwardNetReturnPercent: { ...signal.forwardNetReturnPercent } })); }
  saveSignal(signal: PullbackSignal) {
    this.signals = [...this.signals.filter((item) => item.id !== signal.id), signal];
    this.signals.sort((left, right) => Date.parse(right.confirmedAt) - Date.parse(left.confirmedAt));
  }
  listDecisions() { return this.decisions.map((decision) => ({ ...decision })); }
  saveDecision(decision: PullbackDecision) {
    this.decisions = [
      ...this.decisions.filter((item) => item.symbol !== decision.symbol || item.variant !== decision.variant),
      decision,
    ];
  }
}

class FailingMarketData implements MarketDataPort {
  scanCalls = 0;
  executionCalls = 0;
  async placeOrder(): Promise<never> {
    this.executionCalls += 1;
    throw new Error('Research must never place an order');
  }
  async scanMarkets(_request: MarketScanRequest): Promise<MarketQuote[]> {
    this.scanCalls += 1;
    throw new Error('Binance unavailable');
  }
  async getCandles(_symbol: string, _interval: '1m' | '5m' | '15m' | '1h', _limit: number): Promise<Candle[]> {
    throw new Error('Binance unavailable');
  }
}

class SetupMarketData implements MarketDataPort {
  lastScan: MarketScanRequest | null = null;
  private readonly confirmationOpenSeconds: number;
  private readonly quoteSymbol: string;

  constructor(confirmationOpenMs: number, quoteSymbol = 'BTCUSDT') {
    this.confirmationOpenSeconds = confirmationOpenMs / 1_000;
    this.quoteSymbol = quoteSymbol;
  }

  async scanMarkets(request: MarketScanRequest): Promise<MarketQuote[]> {
    this.lastScan = request;
    return [{
      symbol: this.quoteSymbol,
      price: 93,
      momentumPercent: 0,
      change24hPercent: 0,
      quoteVolume: 1_000_000,
      observedAt: '2026-08-10T12:16:00.000Z',
    }];
  }

  async getCandles(_symbol: string, interval: '1m' | '5m' | '15m' | '1h'): Promise<Candle[]> {
    if (interval === '1h') {
      const first = this.confirmationOpenSeconds - 80 * 3_600;
      return Array.from({ length: 80 }, (_, index) => candle(first + index * 3_600, 100 + index));
    }
    const first = this.confirmationOpenSeconds - 22 * 900;
    return [
      ...Array.from({ length: 20 }, (_, index) => candle(first + index * 900, 100, { volume: 10 })),
      candle(first + 20 * 900, 94, { open: 96, high: 96, low: 93, volume: 10 }),
      candle(first + 21 * 900, 89, { open: 94, high: 91, low: 88, volume: 10 }),
      candle(this.confirmationOpenSeconds, 93, { open: 90, high: 94, low: 89, volume: 50 }),
      candle(this.confirmationOpenSeconds + 900, 93, { open: 93, high: 94, low: 92, volume: 10 }),
    ];
  }
}

class PausingMarketData implements MarketDataPort {
  readonly started: Promise<void>;
  candleCalls = 0;
  private markStarted!: () => void;
  private finishScan: ((quotes: MarketQuote[]) => void) | null = null;

  constructor() {
    this.started = new Promise((resolve) => {
      this.markStarted = resolve;
    });
  }

  scanMarkets(): Promise<MarketQuote[]> {
    this.markStarted();
    return new Promise((resolve) => {
      this.finishScan = resolve;
    });
  }

  async getCandles(): Promise<Candle[]> {
    this.candleCalls += 1;
    return [];
  }

  release() {
    this.finishScan?.([{
      symbol: 'BTCUSDT',
      price: 100,
      momentumPercent: 0,
      change24hPercent: 0,
      quoteVolume: 1_000_000,
      observedAt: '2026-08-10T12:16:00.000Z',
    }]);
  }
}

class MemoryScheduler implements PullbackResearchSchedulerPort {
  intervalMs: number | null = null;
  cancelled = false;

  every(milliseconds: number, _task: () => void | Promise<void>) {
    this.intervalMs = milliseconds;
    return () => {
      this.cancelled = true;
    };
  }
}

function candle(time: number, close: number, overrides: Partial<Candle> = {}): Candle {
  return { time, open: close, high: close + 1, low: close - 1, close, volume: 10, ...overrides };
}

function finishedSignal(input: {
  index: number;
  symbol: string;
  confirmedAt: string;
  netReturnPercent: number;
}): PullbackSignal {
  const entryAt = new Date(Date.parse(input.confirmedAt) + 15 * 60_000).toISOString();
  return {
    id: `${PULLBACK_STRATEGY_VERSION}:basic:${input.symbol}:${input.index}`,
    strategyVersion: PULLBACK_STRATEGY_VERSION,
    symbol: input.symbol,
    variant: 'basic',
    direction: 'up',
    status: 'finished',
    armedAt: input.confirmedAt,
    confirmedAt: input.confirmedAt,
    entryAt,
    entryPrice: 100,
    stopPrice: 95,
    costBps: 30,
    exitAt: new Date(Date.parse(entryAt) + 60 * 60_000).toISOString(),
    exitPrice: 100 + input.netReturnPercent + 0.3,
    exitReason: 'strong_recovery',
    grossReturnPercent: input.netReturnPercent + 0.3,
    netReturnPercent: input.netReturnPercent,
    bestPointPercent: 1,
    worstPointPercent: -0.5,
    forwardNetReturnPercent: { oneHour: input.netReturnPercent, fourHours: input.netReturnPercent, twelveHours: input.netReturnPercent },
  };
}
