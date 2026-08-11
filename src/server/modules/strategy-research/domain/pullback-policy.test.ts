import { describe, expect, it } from 'vitest';

import {
  PULLBACK_STRATEGY_VERSION,
  type PullbackResearchCandle as Candle,
  type PullbackSignal,
} from './pullback-research';
import {
  classifyMarketDirection,
  completedCandles,
  evaluatePullbackSetup,
  updateSignalFromCandles,
} from './pullback-policy';

describe('pullback research policy', () => {
  it('uses only candles that have fully closed', () => {
    const candles = [candle(0, 100), candle(900, 101), candle(1_800, 102)];

    expect(completedCandles(candles, 900, 1_800_000).map((item) => item.time)).toEqual([0, 900]);
  });

  it('allows a rising one-hour market and blocks a strong fall', () => {
    const rising = Array.from({ length: 80 }, (_, index) => candle(index * 3_600, 100 + index));
    const sideways = Array.from({ length: 80 }, (_, index) => candle(index * 3_600, 100));
    const falling = Array.from({ length: 80 }, (_, index) => candle(index * 3_600, 200 - index));

    expect(classifyMarketDirection(rising)).toBe('up');
    expect(classifyMarketDirection(sideways)).toBe('sideways');
    expect(classifyMarketDirection(falling)).toBe('down');
  });

  it('finds a dip followed by recovery and lets activity split the two versions', () => {
    const candles = setupCandles(5);

    expect(evaluatePullbackSetup(candles, 'up').decisions).toEqual({
      basic: 'possible_test_buy',
      activity: 'activity_too_low',
    });
    expect(evaluatePullbackSetup(setupCandles(50), 'sideways').decisions).toEqual({
      basic: 'possible_test_buy',
      activity: 'possible_test_buy',
    });
  });

  it('blocks the same recovery while the broader market falls', () => {
    expect(evaluatePullbackSetup(setupCandles(50), 'down').decisions.basic).toBe('market_falling');
  });

  it('expires a dip that did not recover within three completed candles', () => {
    const stable = Array.from({ length: 20 }, (_, index) => candle(index * 900, 100));
    const candles = [
      ...stable,
      candle(20 * 900, 90),
      candle(21 * 900, 93),
      candle(22 * 900, 96),
      candle(23 * 900, 99),
      candle(24 * 900, 102),
    ];

    expect(evaluatePullbackSetup(candles, 'sideways').decisions.basic).toBe('opportunity_expired');
  });

  it('uses the safety stop before another same-candle exit and deducts costs', () => {
    const signal = openSignal();
    const result = updateSignalFromCandles(signal, [
      candle(Date.parse(signal.entryAt) / 1_000, 100, { high: 110, low: 94, close: 109 }),
    ]);

    expect(result.status).toBe('finished');
    expect(result.exitReason).toBe('safety_stop');
    expect(result.exitPrice).toBe(95);
    expect(result.grossReturnPercent).toBeCloseTo(-5);
    expect(result.netReturnPercent).toBeCloseTo(-5.3);
    expect(result.bestPointPercent).toBeCloseTo(10);
    expect(result.worstPointPercent).toBeCloseTo(-6);
  });

  it('ends at strong recovery before the time limit', () => {
    const signal = openSignal();
    const entryTime = Date.parse(signal.entryAt) / 1_000;
    const result = updateSignalFromCandles(signal, [
      candle(entryTime, 100, { low: 99 }),
      candle(entryTime + 900, 102, { low: 99 }),
      candle(entryTime + 1_800, 105, { low: 101 }),
    ]);

    expect(result.status).toBe('finished');
    expect(result.exitReason).toBe('strong_recovery');
    expect(result.netReturnPercent).toBeCloseTo(4.7);
  });

  it('ends after 12 hours when neither price exit happened first', () => {
    const signal = openSignal();
    const entryTime = Date.parse(signal.entryAt) / 1_000;
    const candles = Array.from({ length: 48 }, (_, index) => {
      const close = index % 2 === 0 ? 100.1 : 99.9;
      return candle(entryTime + index * 900, close, { high: 100.5, low: 99.5 });
    });

    const result = updateSignalFromCandles(signal, candles);

    expect(result.status).toBe('finished');
    expect(result.exitReason).toBe('time_limit');
    expect(result.exitAt).toBe(new Date(Date.parse(signal.entryAt) + 12 * 60 * 60_000).toISOString());
  });
});

function setupCandles(confirmationVolume: number) {
  const stable = Array.from({ length: 20 }, (_, index) => candle(index * 900, 100, { volume: 10 }));
  return [
    ...stable,
    candle(20 * 900, 94, { high: 96, low: 93, open: 96, volume: 10 }),
    candle(21 * 900, 89, { high: 91, low: 88, open: 94, volume: 10 }),
    candle(22 * 900, 93, { high: 94, low: 89, open: 90, volume: confirmationVolume }),
  ];
}

function openSignal(): PullbackSignal {
  return {
    id: 'trend-pullback-v1:basic:BTCUSDT:0',
    strategyVersion: PULLBACK_STRATEGY_VERSION,
    symbol: 'BTCUSDT',
    variant: 'basic',
    direction: 'up',
    status: 'open',
    armedAt: '2026-08-10T00:00:00.000Z',
    confirmedAt: '2026-08-10T00:15:00.000Z',
    entryAt: '2026-08-10T00:30:00.000Z',
    entryPrice: 100,
    stopPrice: 95,
    costBps: 30,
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

function candle(time: number, close: number, overrides: Partial<Candle> = {}): Candle {
  return {
    time,
    open: close,
    high: close + 1,
    low: close - 1,
    close,
    volume: 10,
    ...overrides,
  };
}
