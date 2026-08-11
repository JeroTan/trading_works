// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { TradingSnapshot } from '@/features/trading/types';

import { SessionPerformance } from './SessionPerformance';

afterEach(cleanup);

describe('SessionPerformance', () => {
  it('shows an upward green profit with realized and open-position P&L', () => {
    render(
      <SessionPerformance
        snapshot={snapshot({
          equity: 21.5,
          startingEquity: 20,
          realizedPnl: 1,
          returnPercent: 7.5,
          positions: [position({ unrealizedPnl: 0.5, unrealizedPnlPercent: 5 })],
        })}
        formatDisplay={formatDisplay}
      />,
    );

    const result = screen.getByRole('status', { name: 'Profit since start' });
    expect(result.textContent).toContain('+1.50 USDT');
    expect(result.textContent).toContain('+7.50%');
    expect(result.className).toContain('text-positive');
    expect(screen.getByText('Profit: up since start')).toBeTruthy();
    expect(screen.getByText('+1.00 USDT')).toBeTruthy();
    expect(screen.getByText('+0.50 USDT')).toBeTruthy();
  });

  it('shows a downward red loss without relying on color alone', () => {
    render(
      <SessionPerformance
        snapshot={snapshot({
          equity: 19.25,
          startingEquity: 20,
          realizedPnl: -0.5,
          returnPercent: -3.75,
          positions: [position({ unrealizedPnl: -0.25, unrealizedPnlPercent: -2.5 })],
        })}
        formatDisplay={formatDisplay}
      />,
    );

    const result = screen.getByRole('status', { name: 'Loss since start' });
    expect(result.textContent).toContain('−0.75 USDT');
    expect(result.textContent).toContain('−3.75%');
    expect(result.className).toContain('text-negative');
    expect(screen.getByText('Loss: down since start')).toBeTruthy();
    expect(screen.getByText('Stop-after-losing limit used')).toBeTruthy();
    expect(screen.getByText('75.00%')).toBeTruthy();
  });

  it('explains that tracking begins when no Session has started', () => {
    render(
      <SessionPerformance
        snapshot={snapshot({ startedAt: null, startingEquity: 0, equity: 0, returnPercent: 0 })}
        formatDisplay={formatDisplay}
      />,
    );

    expect(screen.getByRole('status', { name: 'No result yet' }).textContent).toContain('0.00 USDT');
    expect(screen.getByText('Start automatic trading to begin tracking.')).toBeTruthy();
  });
});

const formatDisplay = (value: number) => `${value.toFixed(2)} USDT`;

function snapshot(overrides: Partial<TradingSnapshot> = {}): TradingSnapshot {
  return {
    status: 'running',
    executionMode: 'mainnet-live',
    account: null,
    cashBalance: 20,
    equity: 20,
    startingEquity: 20,
    realizedPnl: 0,
    returnPercent: 0,
    positions: [],
    configuration: {
      lossLimitPercent: 5,
      autoUniverse: true,
      watchlist: ['BTCUSDT'],
      payoutDestination: 'binance',
      positionSizingMode: 'fixed',
      orderSize: 10,
      momentumTriggerPercent: 10,
      lookbackMinutes: 2,
      recheckInterval: 30,
      stopLossPercent: 3,
      takeProfitPercent: 6,
      trailingStopEnabled: true,
      trailingStopPercent: 1,
      trailingTakeProfitStepPercent: 1,
      maxOpenPositions: 1,
    },
    latestQuotes: [],
    activity: [],
    startedAt: '2026-08-10T13:26:30.898Z',
    lastScanAt: '2026-08-10T13:27:00.000Z',
    haltReason: null,
    ...overrides,
  };
}

function position(overrides: Partial<TradingSnapshot['positions'][number]> = {}): TradingSnapshot['positions'][number] {
  return {
    symbol: 'BTCUSDT',
    entryPrice: 64_000,
    currentPrice: 67_200,
    baseQuantity: 0.00015625,
    quoteAmount: 10,
    openedAt: '2026-08-10T13:26:45.000Z',
    unrealizedPnl: 0.5,
    unrealizedPnlPercent: 5,
    stopLossThresholdPercent: 3,
    takeProfitThresholdPercent: 6,
    trailingStopArmed: false,
    ...overrides,
  };
}
