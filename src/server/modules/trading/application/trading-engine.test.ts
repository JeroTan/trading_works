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

  it('halts the whole session when realized loss reaches the Loss Limit', async () => {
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
    });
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
