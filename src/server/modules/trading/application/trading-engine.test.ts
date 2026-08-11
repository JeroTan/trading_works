import { describe, expect, it } from 'vitest';

import { createTradingEngine } from './trading-engine';
import type { ExecutionPort, OrderRequest } from '../ports/execution';
import type { MarketDataPort, MarketQuote, MarketScanRequest } from '../ports/market-data';
import type { PersistedTradingState, TradingStateRepository } from '../ports/trading-state-repository';

describe('TradingEngine', () => {
  it('places a confirmed manual buy while automatic entries stay paused', async () => {
    const execution = new RecordingExecution();
    const engine = createTradingEngine({
      marketData: new StaticMarketData([quote('BTCUSDT', 50_000, 0)]),
      execution,
      initialBalance: 20,
      now: fixedNow,
    });

    const fill = await engine.executeManualOrder({
      side: 'buy', symbol: 'BTCUSDT', quoteAmount: 10,
    });

    expect(fill).toMatchObject({ side: 'buy', symbol: 'BTCUSDT', quoteAmount: 10 });
    expect(execution.requests).toEqual([
      { side: 'buy', symbol: 'BTCUSDT', quoteAmount: 10, referencePrice: 50_000 },
    ]);
    expect(engine.snapshot()).toMatchObject({
      status: 'paused',
      cashBalance: 10,
      positions: [{ symbol: 'BTCUSDT', quoteAmount: 10 }],
    });
  });

  it('serializes a manual buy with a running automatic session', async () => {
    const execution = new RecordingExecution();
    const engine = createTradingEngine({
      marketData: new StaticMarketData([quote('BTCUSDT', 50_000, 0)]),
      execution,
      initialBalance: 20,
      now: fixedNow,
    });
    await engine.start();

    await engine.executeManualOrder({ side: 'buy', symbol: 'BTCUSDT', quoteAmount: 10 });

    expect(execution.requests).toEqual([
      { side: 'buy', symbol: 'BTCUSDT', quoteAmount: 10, referencePrice: 50_000 },
    ]);
    expect(engine.snapshot()).toMatchObject({ status: 'running', cashBalance: 10 });
  });

  it('protects a manual buy from falling back through break-even after a meaningful gain', async () => {
    const engine = createTradingEngine({
      marketData: new SequenceMarketData([
        [quote('BTCUSDT', 100, 0)],
        [quote('BTCUSDT', 100.6, 0)],
        [quote('BTCUSDT', 100.1, 0)],
      ]),
      execution: new RecordingExecution(),
      initialBalance: 20,
      now: fixedNow,
    });
    await engine.executeManualOrder({ side: 'buy', symbol: 'BTCUSDT', quoteAmount: 10 });

    await engine.runCycle();
    expect(engine.snapshot().positions[0]).toMatchObject({
      profitGuardArmed: true,
      stopLossThresholdPercent: 0.2,
    });
    await engine.runCycle();

    expect(engine.snapshot()).toMatchObject({ cashBalance: 20.01, positions: [] });
    expect(engine.snapshot().activity.some((item) => item.message.includes('protected profit'))).toBe(true);
  });

  it('sells all of a managed coin after manual confirmation', async () => {
    const execution = new RecordingExecution();
    const engine = createTradingEngine({
      marketData: new StaticMarketData([quote('BTCUSDT', 50_000, 0)]),
      execution,
      initialBalance: 20,
      now: fixedNow,
    });
    await engine.executeManualOrder({ side: 'buy', symbol: 'BTCUSDT', quoteAmount: 10 });

    const fill = await engine.executeManualOrder({
      side: 'sell', symbol: 'BTCUSDT', baseQuantity: 'all',
    });

    expect(fill).toMatchObject({ side: 'sell', symbol: 'BTCUSDT', baseQuantity: 0.0002 });
    expect(engine.snapshot()).toMatchObject({ cashBalance: 20, positions: [] });
  });

  it('cannot start Orders in mainnet read-only mode', async () => {
    const engine = createTradingEngine({
      marketData: new StaticMarketData([quote('BTCUSDT', 64_000, 4)]),
      execution: new RecordingExecution(),
      executionMode: 'mainnet-readonly',
      initialBalance: 0,
      now: fixedNow,
    });

    await expect(engine.start()).rejects.toThrow('Mainnet read-only mode cannot start a Trading Session.');
    expect(engine.snapshot()).toMatchObject({ status: 'paused', cashBalance: 0, positions: [] });
  });

  it('starts mainnet live from synchronized free Spot USDT instead of simulated Session Cash', async () => {
    const execution = new RecordingExecution();
    const engine = createTradingEngine({
      marketData: new StaticMarketData([quote('BTCUSDT', 50_000, 4)]),
      execution,
      executionMode: 'mainnet-live',
      initialBalance: 0,
      now: fixedNow,
    });
    engine.configure({ orderSize: 10, maxOpenPositions: 1 });

    engine.synchronizeCashBalance(20);
    const result = await engine.start();

    expect(execution.requests).toEqual([
      { side: 'buy', symbol: 'BTCUSDT', quoteAmount: 10, referencePrice: 50_000 },
    ]);
    expect(result).toMatchObject({ executionMode: 'mainnet-live', cashBalance: 10 });
  });

  it('sizes Dynamic entries at one third of current Session Cash under Order Amount ceiling', async () => {
    const execution = new RecordingExecution();
    const engine = createTradingEngine({
      marketData: new StaticMarketData([quote('BTCUSDT', 50_000, 4)]),
      execution,
      executionMode: 'mainnet-live',
      initialBalance: 0,
      now: fixedNow,
    });
    engine.configure({ positionSizingMode: 'dynamic', orderSize: 10, maxOpenPositions: 1 });

    engine.synchronizeCashBalance(20.56);
    await engine.start();

    expect(execution.requests).toEqual([
      { side: 'buy', symbol: 'BTCUSDT', quoteAmount: 6.85, referencePrice: 50_000 },
    ]);
  });

  it('raises a Dynamic entry to Binance minimum when it remains within cash and Order Amount ceiling', async () => {
    const execution = new MinimumAwareExecution(5);
    const engine = createTradingEngine({
      marketData: new StaticMarketData([quote('BTCUSDT', 50_000, 4)]),
      execution,
      executionMode: 'mainnet-live',
      initialBalance: 0,
      now: fixedNow,
    });
    engine.configure({ positionSizingMode: 'dynamic', orderSize: 10, maxOpenPositions: 1 });

    engine.synchronizeCashBalance(12);
    await engine.start();

    expect(execution.requests).toEqual([
      { side: 'buy', symbol: 'BTCUSDT', quoteAmount: 5, referencePrice: 50_000 },
    ]);
  });

  it('does not exceed Order Amount ceiling to satisfy a Binance minimum', async () => {
    const execution = new MinimumAwareExecution(12);
    const engine = createTradingEngine({
      marketData: new StaticMarketData([quote('BTCUSDT', 50_000, 4)]),
      execution,
      executionMode: 'mainnet-live',
      initialBalance: 0,
      now: fixedNow,
    });
    engine.configure({ positionSizingMode: 'dynamic', orderSize: 10, maxOpenPositions: 1 });

    engine.synchronizeCashBalance(20);
    await engine.start();

    expect(execution.requests).toEqual([]);
    expect(engine.snapshot()).toMatchObject({ cashBalance: 20, positions: [] });
  });

  it('does not satisfy a Binance minimum with unavailable Session Cash', async () => {
    const execution = new MinimumAwareExecution(5);
    const engine = createTradingEngine({
      marketData: new StaticMarketData([quote('BTCUSDT', 50_000, 4)]),
      execution,
      executionMode: 'mainnet-live',
      initialBalance: 0,
      now: fixedNow,
    });
    engine.configure({ positionSizingMode: 'dynamic', orderSize: 10, maxOpenPositions: 1 });

    engine.synchronizeCashBalance(4);
    await engine.start();

    expect(execution.requests).toEqual([]);
    expect(engine.snapshot()).toMatchObject({ cashBalance: 4, positions: [] });
  });

  it('enforces server risk ceilings for mainnet live configuration', () => {
    const engine = createTradingEngine({
      marketData: new StaticMarketData([]),
      execution: new RecordingExecution(),
      executionMode: 'mainnet-live',
      initialBalance: 0,
      riskCeilings: { orderSize: 10, maxOpenPositions: 1, lossLimitPercent: 50 },
    });

    expect(engine.snapshot().configuration).toMatchObject({ orderSize: 10, maxOpenPositions: 1, lossLimitPercent: 5 });
    expect(() => engine.configure({ orderSize: 10.01 })).toThrow('orderSize exceeds server risk ceiling of 10');
    expect(() => engine.configure({ maxOpenPositions: 2 })).toThrow('maxOpenPositions exceeds server risk ceiling of 1');
    expect(engine.configure({ lossLimitPercent: 50 }).configuration.lossLimitPercent).toBe(50);
    expect(() => engine.configure({ lossLimitPercent: 50.01 })).toThrow('lossLimitPercent must be between 1 and 50');
  });

  it('opens a paper position when a market crosses the configured momentum trigger', async () => {
    const marketData = new StaticMarketData([
      quote('BTCUSDT', 64_000, 3.6),
      quote('ETHUSDT', 3_200, 1.4),
    ]);
    const execution = new RecordingExecution();
    const engine = createTradingEngine({ marketData, execution, now: fixedNow });

    await engine.start();

    expect(engine.snapshot()).toMatchObject({
      status: 'running',
      cashBalance: 900,
      positions: [
        {
          symbol: 'BTCUSDT',
          entryPrice: 64_000,
          quoteAmount: 100,
        },
      ],
    });
  });

  it('closes a position when its take-profit threshold is reached', async () => {
    const marketData = new SequenceMarketData([
      [quote('SOLUSDT', 100, 3.4)],
      [quote('SOLUSDT', 106, 0.2)],
    ]);
    const engine = createTradingEngine({ marketData, execution: new RecordingExecution(), now: fixedNow });
    engine.configure({ trailingStopEnabled: false });

    await engine.start();
    await engine.runCycle();

    expect(engine.snapshot()).toMatchObject({
      cashBalance: 1_006,
      realizedPnl: 6,
      positions: [],
    });
  });

  it('arms a trailing stop at Take Profit and exits only after momentum pulls back', async () => {
    const marketData = new SequenceMarketData([
      [quote('SOLUSDT', 100, 3.4)],
      [quote('SOLUSDT', 106, 0.2)],
      [quote('SOLUSDT', 105.6, 0.1)],
    ]);
    const engine = createTradingEngine({ marketData, execution: new RecordingExecution(), now: fixedNow });

    await engine.start();
    await engine.runCycle();
    expect(engine.snapshot().positions[0]).toMatchObject({
      trailingStopArmed: true,
      stopLossThresholdPercent: 5.7,
      takeProfitThresholdPercent: 6.1,
    });

    await engine.runCycle();
    expect(engine.snapshot()).toMatchObject({ cashBalance: 1_005.6, positions: [] });
    expect(engine.snapshot().activity.some((activity) => activity.message.includes('trailing stop'))).toBe(true);
  });

  it('halts the whole session and liquidates positions when equity reaches the Loss Limit', async () => {
    const marketData = new SequenceMarketData([
      [quote('BTCUSDT', 100, 3.8)],
      [quote('BTCUSDT', 90, -10)],
    ]);
    const engine = createTradingEngine({ marketData, execution: new RecordingExecution(), now: fixedNow });
    engine.configure({ lossLimitPercent: 1 });

    await engine.start();
    await engine.runCycle();

    expect(engine.snapshot()).toMatchObject({
      status: 'halted',
      cashBalance: 990,
      haltReason: 'Loss Limit reached (1.00%).',
      positions: [],
    });
  });

  it('halts at the exact Loss Limit boundary', async () => {
    const marketData = new SequenceMarketData([
      [quote('BTCUSDT', 100, 3.8)],
      [quote('BTCUSDT', 90, -10)],
    ]);
    const engine = createTradingEngine({ marketData, execution: new RecordingExecution(), now: fixedNow });
    engine.configure({ lossLimitPercent: 1, stopLossPercent: 10 });

    await engine.start();
    await engine.runCycle();

    expect(engine.snapshot()).toMatchObject({
      status: 'halted',
      cashBalance: 990,
      haltReason: 'Loss Limit reached (1.00%).',
      positions: [],
    });
  });

  it('liquidates aggregate losses before individual Stop Loss thresholds', async () => {
    const marketData = new SequenceMarketData([
      [quote('BTCUSDT', 100, 4), quote('ETHUSDT', 100, 4), quote('SOLUSDT', 100, 4)],
      [quote('BTCUSDT', 96, -4), quote('ETHUSDT', 96, -4), quote('SOLUSDT', 96, -4)],
    ]);
    const engine = createTradingEngine({ marketData, execution: new RecordingExecution(), now: fixedNow });
    engine.configure({ lossLimitPercent: 1, stopLossPercent: 5 });

    await engine.start();
    await engine.runCycle();

    expect(engine.snapshot()).toMatchObject({
      status: 'halted',
      cashBalance: 988,
      realizedPnl: -12,
      positions: [],
    });
  });

  it('halts immediately and keeps retryable positions when a Loss Limit exit fails', async () => {
    const marketData = new SequenceMarketData([
      [quote('BTCUSDT', 100, 4)],
      [quote('BTCUSDT', 90, -10)],
    ]);
    const engine = createTradingEngine({ marketData, execution: new FailingSellExecution(), now: fixedNow });
    engine.configure({ lossLimitPercent: 1 });

    await engine.start();
    await engine.runCycle();

    expect(engine.snapshot()).toMatchObject({ status: 'halted', positions: [{ symbol: 'BTCUSDT' }] });
    expect(engine.snapshot().activity[0].message).toContain('Loss Limit exit failed');
    await expect(engine.start()).rejects.toThrow('Loss Limit exits remain open');
  });

  it('halts when exit slippage crosses the Loss Limit', async () => {
    const marketData = new SequenceMarketData([
      [quote('BTCUSDT', 100, 4)],
      [quote('BTCUSDT', 96, -4)],
    ]);
    const engine = createTradingEngine({ marketData, execution: new SlippageSellExecution(), now: fixedNow });
    engine.configure({ lossLimitPercent: 1, stopLossPercent: 3 });

    await engine.start();
    await engine.runCycle();

    expect(engine.snapshot()).toMatchObject({ status: 'halted', cashBalance: 989, realizedPnl: -11 });
  });

  it('preserves Loss Limit baseline when a paused session resumes', async () => {
    const marketData = new SequenceMarketData([
      [quote('BTCUSDT', 100, 4)],
      [quote('BTCUSDT', 98, 0)],
      [quote('BTCUSDT', 98, 0)],
    ]);
    const engine = createTradingEngine({ marketData, execution: new RecordingExecution(), now: fixedNow });
    engine.configure({ lossLimitPercent: 5, stopLossPercent: 10 });

    await engine.start();
    await engine.runCycle();
    await engine.pause();
    await engine.start();

    expect(engine.snapshot()).toMatchObject({ startingEquity: 1_000, equity: 998, returnPercent: -0.2 });
  });

  it('does not place an order when paused during an in-flight market scan', async () => {
    const marketData = new DeferredMarketData();
    const engine = createTradingEngine({ marketData, execution: new RecordingExecution(), now: fixedNow });

    await engine.start();
    const cycling = engine.runCycle();
    await marketData.requested;
    const pausing = engine.pause();
    marketData.resolve([quote('BTCUSDT', 100, 4)]);
    await Promise.all([cycling, pausing]);

    expect(engine.snapshot()).toMatchObject({ status: 'paused', positions: [] });
  });

  it('waits for an in-flight fill before returning the paused snapshot', async () => {
    const execution = new DeferredBuyExecution();
    const engine = createTradingEngine({
      marketData: new StaticMarketData([quote('BTCUSDT', 100, 4)]),
      execution,
      now: fixedNow,
    });

    const starting = engine.start();
    await execution.requested;
    let pauseResolved = false;
    const pausing = engine.pause().then((snapshot) => {
      pauseResolved = true;
      return snapshot;
    });
    await Promise.resolve();
    expect(pauseResolved).toBe(false);
    execution.resolve();
    const [, pausedSnapshot] = await Promise.all([starting, pausing]);

    expect(pausedSnapshot).toMatchObject({ status: 'paused', positions: [{ symbol: 'BTCUSDT' }] });
  });

  it('keeps protecting open positions while new entries are paused', async () => {
    const execution = new RecordingExecution();
    const engine = createTradingEngine({
      marketData: new SequenceMarketData([
        [quote('BTCUSDT', 100, 4)],
        [quote('BTCUSDT', 97, -3)],
      ]),
      execution,
      now: fixedNow,
    });

    await engine.start();
    await engine.pause();
    await engine.runCycle();

    expect(execution.requests.map((request) => request.side)).toEqual(['buy', 'sell']);
    expect(engine.snapshot()).toMatchObject({ status: 'paused', cashBalance: 997, positions: [] });
  });

  it('restores durable positions paused and schedules their exit supervisor after restart', async () => {
    const repository = new InMemoryTradingStateRepository();
    const first = createTradingEngine({
      marketData: new StaticMarketData([quote('BTCUSDT', 100, 4)]),
      execution: new RecordingExecution(),
      stateRepository: repository,
      now: fixedNow,
    });
    await first.start();

    const scheduler = new RecordingScheduler();
    const restored = createTradingEngine({
      marketData: new StaticMarketData([quote('BTCUSDT', 100, 0)]),
      execution: new RecordingExecution(),
      stateRepository: repository,
      scheduler,
      now: fixedNow,
    });

    expect(restored.snapshot()).toMatchObject({ status: 'paused', cashBalance: 900, positions: [{ symbol: 'BTCUSDT' }] });
    expect(scheduler.intervals).toEqual([12_000]);

    restored.configure({ recheckInterval: 20 });
    expect(scheduler.intervals).toEqual([12_000, 6_000]);
  });

  it('backfills Fixed Sizing when restoring state written before sizing modes existed', () => {
    const repository = new InMemoryTradingStateRepository();
    createTradingEngine({
      marketData: new StaticMarketData([]),
      execution: new RecordingExecution(),
      stateRepository: repository,
      now: fixedNow,
    });
    delete (repository.state!.configuration as { positionSizingMode?: unknown }).positionSizingMode;

    const restored = createTradingEngine({
      marketData: new StaticMarketData([]),
      execution: new RecordingExecution(),
      stateRepository: repository,
      now: fixedNow,
    });

    expect(restored.snapshot().configuration.positionSizingMode).toBe('fixed');
  });

  it('reconciles a durable Order Intent on boot even when no Position was persisted', async () => {
    const repository = new InMemoryTradingStateRepository();
    createTradingEngine({
      marketData: new StaticMarketData([]),
      execution: new RecordingExecution(),
      stateRepository: repository,
      now: fixedNow,
    });
    const scheduler = new RecordingScheduler();
    const execution = new BootPendingBuyExecution();
    const restored = createTradingEngine({
      marketData: new StaticMarketData([quote('BTCUSDT', 100, 0)]),
      execution,
      stateRepository: repository,
      scheduler,
      now: fixedNow,
    });

    expect(scheduler.oneShots).toHaveLength(1);
    await scheduler.oneShots[0]!();

    expect(restored.snapshot()).toMatchObject({
      status: 'paused',
      cashBalance: 900,
      positions: [{ symbol: 'BTCUSDT' }],
    });
    expect(execution.pending).toBe(false);
  });

  it('persists a fill before acknowledging its durable Order Intent', async () => {
    const repository = new InMemoryTradingStateRepository();
    const execution = new PersistenceAwareExecution(repository);
    const engine = createTradingEngine({
      marketData: new StaticMarketData([quote('BTCUSDT', 100, 4)]),
      execution,
      stateRepository: repository,
      now: fixedNow,
    });

    await engine.start();

    expect(execution.acknowledgedAfterPersist).toBe(true);
  });

  it('serializes a concurrent restart behind the pending pause transition', async () => {
    const execution = new DeferredBuyExecution();
    const engine = createTradingEngine({
      marketData: new SequenceMarketData([[], [quote('BTCUSDT', 100, 4)]]),
      execution,
      now: fixedNow,
    });

    await engine.start();
    const cycling = engine.runCycle();
    await execution.requested;
    const pausing = engine.pause();
    const restarting = engine.start();
    execution.resolve();
    const [, pausedSnapshot, restartedSnapshot] = await Promise.all([cycling, pausing, restarting]);

    expect(pausedSnapshot.status).toBe('paused');
    expect(restartedSnapshot.status).toBe('running');
  });

  it('tracks an ambiguous buy on the next cycle even after its signal disappears', async () => {
    const marketData = new SequenceMarketData([
      [quote('BTCUSDT', 100, 4)],
      [quote('BTCUSDT', 101, 0)],
    ]);
    const engine = createTradingEngine({ marketData, execution: new ReconciledBuyExecution(), now: fixedNow });

    await engine.start();
    expect(engine.snapshot().positions).toEqual([]);
    await engine.runCycle();

    expect(engine.snapshot()).toMatchObject({ cashBalance: 900, positions: [{ symbol: 'BTCUSDT' }] });
  });

  it('opens only strongest candidates up to Position capacity', async () => {
    const engine = createTradingEngine({
      marketData: new StaticMarketData([
        quote('BTCUSDT', 100, 4),
        quote('ETHUSDT', 100, 6),
        quote('SOLUSDT', 100, 5),
      ]),
      execution: new RecordingExecution(),
      now: fixedNow,
    });
    engine.configure({ maxOpenPositions: 2 });

    await engine.start();

    expect(engine.snapshot()).toMatchObject({
      cashBalance: 800,
      positions: [{ symbol: 'ETHUSDT' }, { symbol: 'SOLUSDT' }],
    });
  });

  it('does not open a Position when available cash is below Order Size', async () => {
    const engine = createTradingEngine({
      marketData: new StaticMarketData([quote('BTCUSDT', 100, 10)]),
      execution: new RecordingExecution(),
      initialBalance: 50,
      now: fixedNow,
    });

    await engine.start();

    expect(engine.snapshot()).toMatchObject({ cashBalance: 50, equity: 50, positions: [] });
  });

  it('closes one Position at exact Stop Loss without halting Trading Session', async () => {
    const engine = createTradingEngine({
      marketData: new SequenceMarketData([
        [quote('BTCUSDT', 100, 4)],
        [quote('BTCUSDT', 97, -3)],
      ]),
      execution: new RecordingExecution(),
      now: fixedNow,
    });
    engine.configure({ lossLimitPercent: 50 });

    await engine.start();
    await engine.runCycle();

    expect(engine.snapshot()).toMatchObject({
      status: 'running',
      cashBalance: 997,
      realizedPnl: -3,
      positions: [],
      haltReason: null,
    });
  });

  it('records a failed market scan and keeps Trading Session available for retry', async () => {
    const engine = createTradingEngine({
      marketData: new FailingMarketData(),
      execution: new RecordingExecution(),
      now: fixedNow,
    });

    await engine.start();

    expect(engine.snapshot()).toMatchObject({ status: 'running', lastScanAt: null, positions: [] });
    expect(engine.snapshot().activity[0]).toMatchObject({ type: 'scan_failed' });
    expect(engine.snapshot().activity[0].message).toContain('Binance unavailable.');
  });

  it('starts a new Trading Session from post-loss equity after a flat halt', async () => {
    const engine = createTradingEngine({
      marketData: new SequenceMarketData([
        [quote('BTCUSDT', 100, 4)],
        [quote('BTCUSDT', 90, -10)],
        [quote('BTCUSDT', 90, -10)],
      ]),
      execution: new RecordingExecution(),
      now: fixedNow,
    });
    engine.configure({ lossLimitPercent: 1 });

    await engine.start();
    await engine.runCycle();
    await engine.start();

    expect(engine.snapshot()).toMatchObject({
      status: 'running',
      cashBalance: 990,
      equity: 990,
      startingEquity: 990,
      realizedPnl: 0,
      haltReason: null,
    });
  });

  it('retries a failed Loss Limit exit in close-only mode until flat', async () => {
    const engine = createTradingEngine({
      marketData: new SequenceMarketData([
        [quote('BTCUSDT', 100, 4)],
        [quote('BTCUSDT', 90, -10)],
        [quote('BTCUSDT', 90, -10)],
      ]),
      execution: new FailOnceSellExecution(),
      now: fixedNow,
    });
    engine.configure({ lossLimitPercent: 1 });

    await engine.start();
    await engine.runCycle();
    expect(engine.snapshot()).toMatchObject({ status: 'halted', positions: [{ symbol: 'BTCUSDT' }] });

    await engine.runCycle();

    expect(engine.snapshot()).toMatchObject({ status: 'halted', cashBalance: 990, positions: [] });
    await expect(engine.start()).resolves.toMatchObject({ status: 'running' });
  });

  it('schedules one background cycle and cancels it when Operator pauses', async () => {
    const scheduler = new RecordingScheduler();
    const engine = createTradingEngine({
      marketData: new StaticMarketData([]),
      execution: new RecordingExecution(),
      scheduler,
      now: fixedNow,
    });

    await engine.start();
    await engine.start();
    await engine.pause();

    expect(scheduler.intervals).toEqual([12_000]);
    expect(scheduler.cancelled).toBe(true);
  });

  it('reschedules background checks when Recheck Interval changes', async () => {
    const scheduler = new RecordingScheduler();
    const engine = createTradingEngine({
      marketData: new StaticMarketData([]),
      execution: new RecordingExecution(),
      scheduler,
      now: fixedNow,
    });

    await engine.start();
    engine.configure({ recheckInterval: 20 });

    expect(scheduler.intervals).toEqual([12_000, 6_000]);
    expect(scheduler.cancelled).toBe(true);
  });

  it('does not immediately rebuy a symbol during its volatility cooldown', async () => {
    const marketData = new SequenceMarketData([
      [quote('BTCUSDT', 100, 4)],
      [quote('BTCUSDT', 97, -3)],
      [quote('BTCUSDT', 100, 4)],
    ]);
    const execution = new RecordingExecution();
    const engine = createTradingEngine({ marketData, execution, now: fixedNow });

    await engine.start();
    await engine.runCycle();
    await engine.runCycle();

    expect(execution.requests.map((request) => request.side)).toEqual(['buy', 'sell']);
    expect(engine.snapshot().positions).toEqual([]);
  });

  it('rejects non-USDT Watchlist markets at the domain boundary', () => {
    const engine = createTradingEngine({ marketData: new StaticMarketData([]), execution: new RecordingExecution() });

    expect(() => engine.configure({ autoUniverse: false, watchlist: ['ETHBTC'] })).toThrow(
      'Watchlist supports Binance USDT spot symbols only.',
    );
  });

  it('considers only Watchlist markets when Auto Universe is off', async () => {
    const marketData = new FilteringMarketData([
      quote('BTCUSDT', 64_000, 4.1),
      quote('SOLUSDT', 150, 5.2),
    ]);
    const engine = createTradingEngine({ marketData, execution: new RecordingExecution(), now: fixedNow });
    engine.configure({ autoUniverse: false, watchlist: ['BTCUSDT'] });

    await engine.start();

    expect(engine.snapshot().positions.map((position) => position.symbol)).toEqual(['BTCUSDT']);
  });

  it('keeps an open position in later scans even when it leaves Auto Universe leaders', async () => {
    const engine = createTradingEngine({
      marketData: new HeldPositionMarketData(),
      execution: new RecordingExecution(),
      now: fixedNow,
    });

    await engine.start();
    await engine.runCycle();

    expect(engine.snapshot()).toMatchObject({ cashBalance: 994, positions: [] });
  });
});

const fixedNow = () => new Date('2026-08-10T07:00:00.000Z');

const quote = (symbol: string, price: number, momentumPercent: number) => ({
  symbol,
  price,
  momentumPercent,
  change24hPercent: momentumPercent,
  quoteVolume: 1_000_000,
  observedAt: fixedNow().toISOString(),
});

class StaticMarketData implements MarketDataPort {
  constructor(private readonly quotes: Awaited<ReturnType<MarketDataPort['scanMarkets']>>) {}

  async scanMarkets(_request: MarketScanRequest) {
    return this.quotes;
  }

  async getCandles() {
    return [];
  }
}

class SequenceMarketData implements MarketDataPort {
  private index = 0;

  constructor(private readonly scans: Array<Awaited<ReturnType<MarketDataPort['scanMarkets']>>>) {}

  async scanMarkets(_request: MarketScanRequest) {
    const scan = this.scans[Math.min(this.index, this.scans.length - 1)];
    this.index += 1;
    return scan;
  }

  async getCandles() {
    return [];
  }
}

class FilteringMarketData implements MarketDataPort {
  constructor(private readonly quotes: Awaited<ReturnType<MarketDataPort['scanMarkets']>>) {}

  async scanMarkets(request: MarketScanRequest) {
    if (request.universe === 'auto') return this.quotes;
    return this.quotes.filter((item) => request.universe.includes(item.symbol));
  }

  async getCandles() {
    return [];
  }
}

class HeldPositionMarketData implements MarketDataPort {
  private scan = 0;

  async scanMarkets(request: MarketScanRequest) {
    this.scan += 1;
    if (this.scan === 1) return [quote('BTCUSDT', 100, 4)];
    return request.includeSymbols?.includes('BTCUSDT') ? [quote('BTCUSDT', 94, -6)] : [];
  }

  async getCandles() {
    return [];
  }
}

class DeferredMarketData implements MarketDataPort {
  private scan = 0;
  private signalRequested!: () => void;
  private resolveQuotes!: (quotes: Awaited<ReturnType<MarketDataPort['scanMarkets']>>) => void;
  readonly requested = new Promise<void>((resolve) => {
    this.signalRequested = resolve;
  });
  private readonly quotes = new Promise<Awaited<ReturnType<MarketDataPort['scanMarkets']>>>((resolve) => {
    this.resolveQuotes = resolve;
  });

  scanMarkets() {
    this.scan += 1;
    if (this.scan === 1) return Promise.resolve([]);
    this.signalRequested();
    return this.quotes;
  }

  resolve(quotes: Awaited<ReturnType<MarketDataPort['scanMarkets']>>) {
    this.resolveQuotes(quotes);
  }

  async getCandles() {
    return [];
  }
}

class DeferredBuyExecution implements ExecutionPort {
  private signalRequested!: () => void;
  private resolveFill!: (fill: Awaited<ReturnType<ExecutionPort['placeOrder']>>) => void;
  readonly requested = new Promise<void>((resolve) => {
    this.signalRequested = resolve;
  });
  private readonly fill = new Promise<Awaited<ReturnType<ExecutionPort['placeOrder']>>>((resolve) => {
    this.resolveFill = resolve;
  });

  placeOrder(request: OrderRequest) {
    this.signalRequested();
    if (request.side === 'sell') return new RecordingExecution().placeOrder(request);
    return this.fill;
  }

  resolve() {
    this.resolveFill({
      id: 'deferred-buy',
      side: 'buy',
      symbol: 'BTCUSDT',
      quoteAmount: 100,
      baseQuantity: 1,
      price: 100,
      filledAt: fixedNow().toISOString(),
    });
  }
}

class RecordingExecution implements ExecutionPort {
  readonly requests: OrderRequest[] = [];

  async placeOrder(request: OrderRequest) {
    this.requests.push(request);
    const baseQuantity = request.side === 'buy' ? request.quoteAmount / request.referencePrice : request.baseQuantity;
    return {
      id: 'paper-1',
      ...request,
      quoteAmount: request.side === 'buy' ? request.quoteAmount : request.baseQuantity * request.referencePrice,
      baseQuantity,
      price: request.referencePrice,
      filledAt: fixedNow().toISOString(),
    };
  }
}

class MinimumAwareExecution extends RecordingExecution {
  constructor(private readonly minimum: number) {
    super();
  }

  minimumBuyQuoteAmount() {
    return Promise.resolve(this.minimum);
  }
}

class FailingSellExecution extends RecordingExecution {
  override placeOrder(request: OrderRequest) {
    if (request.side === 'sell') return Promise.reject(new Error('Testnet unavailable.'));
    return super.placeOrder(request);
  }
}

class SlippageSellExecution extends RecordingExecution {
  override placeOrder(request: OrderRequest) {
    if (request.side === 'buy') return super.placeOrder(request);
    return Promise.resolve({
      id: 'paper-slippage',
      ...request,
      quoteAmount: request.baseQuantity * 89,
      price: 89,
      filledAt: fixedNow().toISOString(),
    });
  }
}

class FailOnceSellExecution extends RecordingExecution {
  private failed = false;

  override placeOrder(request: OrderRequest) {
    if (request.side === 'sell' && !this.failed) {
      this.failed = true;
      return Promise.reject(new Error('Temporary Testnet failure.'));
    }
    return super.placeOrder(request);
  }
}

class FailingMarketData implements MarketDataPort {
  async scanMarkets(): Promise<MarketQuote[]> {
    throw new Error('Binance unavailable.');
  }

  async getCandles() {
    return [];
  }
}

class RecordingScheduler {
  readonly intervals: number[] = [];
  readonly oneShots: Array<() => Promise<void>> = [];
  cancelled = false;

  every(intervalMs: number, _task: () => Promise<void>) {
    this.intervals.push(intervalMs);
    return () => {
      this.cancelled = true;
    };
  }

  once(_delayMs: number, task: () => Promise<void>) {
    this.oneShots.push(task);
  }
}

class ReconciledBuyExecution extends RecordingExecution {
  private pending = false;

  override placeOrder(request: OrderRequest) {
    if (request.side === 'buy' && !this.pending) {
      this.pending = true;
      return Promise.reject(new Error('Order outcome unknown.'));
    }
    return super.placeOrder(request);
  }

  async reconcilePending() {
    if (!this.pending) return [];
    this.pending = false;
    return [{
      id: 'reconciled-buy',
      side: 'buy' as const,
      symbol: 'BTCUSDT',
      quoteAmount: 100,
      baseQuantity: 1,
      price: 100,
      filledAt: fixedNow().toISOString(),
    }];
  }
}

class InMemoryTradingStateRepository implements TradingStateRepository {
  state: PersistedTradingState | null = null;

  loadTradingState() {
    return this.state ? structuredClone(this.state) : null;
  }

  saveTradingState(state: PersistedTradingState) {
    this.state = structuredClone(state);
  }
}

class PersistenceAwareExecution extends RecordingExecution {
  acknowledgedAfterPersist = false;

  constructor(private readonly repository: InMemoryTradingStateRepository) {
    super();
  }

  acknowledgeFill() {
    this.acknowledgedAfterPersist = this.repository.state?.positions.some((position) => position.symbol === 'BTCUSDT') ?? false;
  }
}

class BootPendingBuyExecution extends RecordingExecution {
  pending = true;

  hasPendingOrders() {
    return this.pending;
  }

  async reconcilePending() {
    if (!this.pending) return [];
    this.pending = false;
    return [{
      id: 'boot-reconciled-buy',
      intentId: 'tw-boot-recovery',
      side: 'buy' as const,
      symbol: 'BTCUSDT',
      quoteAmount: 100,
      baseQuantity: 1,
      price: 100,
      filledAt: fixedNow().toISOString(),
    }];
  }
}
