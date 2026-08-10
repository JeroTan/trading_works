import { describe, expect, it } from 'vitest';

import {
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
    expect(getPositionExitReason(position(unrealizedPnlPercent), defaultTradingConfiguration)).toBe(reason);
  });

  it('normalizes and de-duplicates Watchlist symbols', () => {
    const configuration = validateTradingConfiguration({
      ...defaultTradingConfiguration,
      autoUniverse: false,
      watchlist: [' btcusdt ', 'BTCUSDT', 'ethusdt'],
    });

    expect(configuration.watchlist).toEqual(['BTCUSDT', 'ETHUSDT']);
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
  };
}
