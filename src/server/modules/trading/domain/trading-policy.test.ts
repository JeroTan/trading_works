import { describe, expect, it } from 'vitest';

import {
  advanceTrailingStop,
  calculateLossLimitDrawdownPercent,
  getPositionExitReason,
  hasReachedLossLimit,
  validateTradingConfiguration,
} from './trading-policy';
import { defaultTradingConfiguration, type Position } from './trading-session';

describe('Trading policy', () => {
  it('treats exact Loss Limit threshold as reached', () => {
    const drawdown = calculateLossLimitDrawdownPercent(1_000, 950);

    expect(drawdown).toBe(5);
    expect(hasReachedLossLimit(drawdown, 5)).toBe(true);
  });

  it('keeps Loss Limit neutral when starting equity is zero', () => {
    expect(calculateLossLimitDrawdownPercent(0, 0)).toBe(0);
  });

  it.each([
    [6, 'take profit'],
    [-3, 'stop loss'],
    [2, null],
  ] as const)('maps %s%% Position return to %s', (unrealizedPnlPercent, reason) => {
    expect(getPositionExitReason(position(unrealizedPnlPercent), {
      ...defaultTradingConfiguration,
      trailingStopEnabled: false,
    })).toBe(reason);
  });

  it('arms and advances a trailing stop after Take Profit is reached', () => {
    const armed = advanceTrailingStop(position(6), defaultTradingConfiguration);

    expect(armed).toMatchObject({
      trailingStopArmed: true,
      stopLossThresholdPercent: 5.7,
      takeProfitThresholdPercent: 6.1,
    });
    expect(getPositionExitReason({ ...armed, unrealizedPnlPercent: 5.6 }, defaultTradingConfiguration)).toBe('trailing stop');
  });

  it('normalizes and de-duplicates Watchlist symbols', () => {
    const configuration = validateTradingConfiguration({
      ...defaultTradingConfiguration,
      autoUniverse: false,
      watchlist: [' btcusdt ', 'BTCUSDT', 'ethusdt'],
    });

    expect(configuration.watchlist).toEqual(['BTCUSDT', 'ETHUSDT']);
  });

  it.each([
    ['lossLimitPercent', 0.49, 50.01],
    ['orderSize', 9.99, 100_000.01],
    ['momentumTriggerPercent', 0.09, 100.01],
    ['lookbackMinutes', 0, 61],
    ['recheckInterval', 0, 61],
    ['stopLossPercent', 0.09, 50.01],
    ['takeProfitPercent', 0.09, 200.01],
    ['trailingStopPercent', 0.09, 50.01],
    ['trailingTakeProfitStepPercent', 0.09, 50.01],
    ['maxOpenPositions', 0, 11],
  ] as const)('rejects %s outside its risk boundary', (key, belowMinimum, aboveMaximum) => {
    expect(() => validateTradingConfiguration({ ...defaultTradingConfiguration, [key]: belowMinimum })).toThrow(
      `${key} must be between`,
    );
    expect(() => validateTradingConfiguration({ ...defaultTradingConfiguration, [key]: aboveMaximum })).toThrow(
      `${key} must be between`,
    );
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'rejects a non-finite numeric setting: %s',
    (orderSize) => {
      expect(() => validateTradingConfiguration({ ...defaultTradingConfiguration, orderSize })).toThrow(
        'orderSize must be between 10 and 100000.',
      );
    },
  );

  it.each([
    ['lookbackMinutes', 1.5],
    ['recheckInterval', 1.5],
    ['maxOpenPositions', 2.5],
  ] as const)('rejects fractional %s', (key, value) => {
    expect(() => validateTradingConfiguration({ ...defaultTradingConfiguration, [key]: value })).toThrow(
      `${key} must be a whole number.`,
    );
  });

  it('accepts exact minimum and maximum risk boundaries', () => {
    expect(
      validateTradingConfiguration({
        ...defaultTradingConfiguration,
        lossLimitPercent: 0.5,
        orderSize: 100_000,
        momentumTriggerPercent: 0.1,
        lookbackMinutes: 60,
        recheckInterval: 60,
        stopLossPercent: 50,
        takeProfitPercent: 200,
        trailingStopPercent: 50,
        trailingTakeProfitStepPercent: 50,
        maxOpenPositions: 10,
      }),
    ).toMatchObject({
      lossLimitPercent: 0.5,
      orderSize: 100_000,
      momentumTriggerPercent: 0.1,
      lookbackMinutes: 60,
      recheckInterval: 60,
      stopLossPercent: 50,
      takeProfitPercent: 200,
      trailingStopPercent: 50,
      trailingTakeProfitStepPercent: 50,
      maxOpenPositions: 10,
    });
  });

  it('requires at least one Watchlist market when Auto Universe is off', () => {
    expect(() =>
      validateTradingConfiguration({
        ...defaultTradingConfiguration,
        autoUniverse: false,
        watchlist: [' ', ''],
      }),
    ).toThrow('Watchlist needs at least one market.');
  });

  it('allows an empty stored Watchlist while Auto Universe owns market selection', () => {
    expect(
      validateTradingConfiguration({
        ...defaultTradingConfiguration,
        autoUniverse: true,
        watchlist: [],
      }).watchlist,
    ).toEqual([]);
  });

  it.each(['ETHBTC', 'BTC/USDT', 'BTC-USDT', 'USDT'])('rejects unsupported Watchlist symbol %s', (symbol) => {
    expect(() =>
      validateTradingConfiguration({
        ...defaultTradingConfiguration,
        autoUniverse: false,
        watchlist: [symbol],
      }),
    ).toThrow('Watchlist supports Binance USDT spot symbols only.');
  });
});

function position(unrealizedPnlPercent: number): Position {
  return {
    symbol: 'BTCUSDT',
    entryPrice: 100,
    currentPrice: 100 + unrealizedPnlPercent,
    baseQuantity: 1,
    quoteAmount: 100,
    openedAt: '2026-08-10T07:00:00.000Z',
    unrealizedPnl: unrealizedPnlPercent,
    unrealizedPnlPercent,
    stopLossThresholdPercent: -3,
    takeProfitThresholdPercent: 6,
    trailingStopArmed: false,
  };
}
