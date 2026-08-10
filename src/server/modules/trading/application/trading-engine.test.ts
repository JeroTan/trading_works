import { describe, expect, it } from 'vitest';

import { createTradingEngine } from './trading-engine';
import type { ExecutionPort, OrderRequest } from '../ports/execution';
import type { MarketDataPort, MarketScanRequest } from '../ports/market-data';

describe('TradingEngine', () => {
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

    await engine.start();
    await engine.runCycle();

    expect(engine.snapshot()).toMatchObject({
      cashBalance: 1_006,
      realizedPnl: 6,
      positions: [],
    });
  });

  it('halts the whole session and liquidates positions when equity reaches the Loss Limit', async () => {
    const marketData = new SequenceMarketData([
      [quote('BTCUSDT', 100, 3.8)],
      [quote('BTCUSDT', 94, -6)],
    ]);
    const engine = createTradingEngine({ marketData, execution: new RecordingExecution(), now: fixedNow });
    engine.configure({ lossLimitPercent: 0.5 });

    await engine.start();
    await engine.runCycle();

    expect(engine.snapshot()).toMatchObject({
      status: 'halted',
      cashBalance: 994,
      haltReason: 'Loss Limit reached (0.60%).',
      positions: [],
    });
  });

  it('halts at the exact Loss Limit boundary', async () => {
    const marketData = new SequenceMarketData([
      [quote('BTCUSDT', 100, 3.8)],
      [quote('BTCUSDT', 95, -5)],
    ]);
    const engine = createTradingEngine({ marketData, execution: new RecordingExecution(), now: fixedNow });
    engine.configure({ lossLimitPercent: 0.5, stopLossPercent: 10 });

    await engine.start();
    await engine.runCycle();

    expect(engine.snapshot()).toMatchObject({
      status: 'halted',
      cashBalance: 995,
      haltReason: 'Loss Limit reached (0.50%).',
      positions: [],
    });
  });

  it('liquidates aggregate losses before individual Stop Loss thresholds', async () => {
    const marketData = new SequenceMarketData([
      [quote('BTCUSDT', 100, 4), quote('ETHUSDT', 100, 4), quote('SOLUSDT', 100, 4)],
      [quote('BTCUSDT', 98, -2), quote('ETHUSDT', 98, -2), quote('SOLUSDT', 98, -2)],
    ]);
    const engine = createTradingEngine({ marketData, execution: new RecordingExecution(), now: fixedNow });
    engine.configure({ lossLimitPercent: 0.5, stopLossPercent: 3 });

    await engine.start();
    await engine.runCycle();

    expect(engine.snapshot()).toMatchObject({
      status: 'halted',
      cashBalance: 994,
      realizedPnl: -6,
      positions: [],
    });
  });

  it('halts immediately and keeps retryable positions when a Loss Limit exit fails', async () => {
    const marketData = new SequenceMarketData([
      [quote('BTCUSDT', 100, 4)],
      [quote('BTCUSDT', 94, -6)],
    ]);
    const engine = createTradingEngine({ marketData, execution: new FailingSellExecution(), now: fixedNow });
    engine.configure({ lossLimitPercent: 0.5 });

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
    engine.configure({ lossLimitPercent: 0.5, stopLossPercent: 3 });

    await engine.start();
    await engine.runCycle();

    expect(engine.snapshot()).toMatchObject({ status: 'halted', cashBalance: 994, realizedPnl: -6 });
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
  async placeOrder(request: OrderRequest) {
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
      quoteAmount: request.baseQuantity * 94,
      price: 94,
      filledAt: fixedNow().toISOString(),
    });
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
