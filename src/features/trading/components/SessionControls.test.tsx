// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { TradingSnapshot } from '../types';
import { SessionControls } from './SessionControls';

afterEach(cleanup);

describe('SessionControls', () => {
  it('lets Operator start and pause Trading Session through one control', () => {
    const onControl = vi.fn(async () => undefined);
    const { rerender } = renderControls({ snapshot: snapshot({ status: 'paused' }), onControl });

    fireEvent.click(screen.getByRole('button', { name: 'Start trading' }));
    expect(onControl).toHaveBeenLastCalledWith('start');

    rerender(
      <SessionControls
        snapshot={snapshot({ status: 'running' })}
        pending={false}
        onControl={onControl}
        onLossLimit={vi.fn(async () => undefined)}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Pause trading' }));
    expect(onControl).toHaveBeenLastCalledWith('pause');
  });

  it('commits a valid Loss Limit and restores invalid input', () => {
    const onLossLimit = vi.fn(async () => undefined);
    renderControls({ onLossLimit });
    const input = screen.getByRole('spinbutton', { name: /Loss Limit/i }) as HTMLInputElement;

    fireEvent.change(input, { target: { value: '0.4' } });
    fireEvent.blur(input);
    expect(onLossLimit).not.toHaveBeenCalled();
    expect(input.value).toBe('5');

    fireEvent.change(input, { target: { value: '10' } });
    fireEvent.blur(input);
    expect(onLossLimit).toHaveBeenCalledWith(10);
  });

  it('blocks a new session while halted Positions remain in close-only retry', () => {
    renderControls({
      snapshot: snapshot({
        status: 'halted',
        haltReason: 'Loss Limit reached (5.00%).',
        positions: [position],
      }),
    });

    const button = screen.getByRole('button', { name: 'Closing positions…' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByText(/Retrying exits until all positions close/i)).toBeTruthy();
  });
});

function renderControls(overrides: Partial<Parameters<typeof SessionControls>[0]> = {}) {
  return render(
    <SessionControls
      snapshot={snapshot()}
      pending={false}
      onControl={vi.fn(async () => undefined)}
      onLossLimit={vi.fn(async () => undefined)}
      {...overrides}
    />,
  );
}

function snapshot(overrides: Partial<TradingSnapshot> = {}): TradingSnapshot {
  return {
    status: 'paused',
    executionMode: 'testnet',
    cashBalance: 1_000,
    equity: 1_000,
    startingEquity: 1_000,
    realizedPnl: 0,
    returnPercent: 0,
    positions: [],
    configuration: {
      lossLimitPercent: 5,
      autoUniverse: true,
      watchlist: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'],
      payoutDestination: 'binance',
      orderSize: 100,
      momentumTriggerPercent: 3,
      lookbackMinutes: 5,
      stopLossPercent: 3,
      takeProfitPercent: 6,
      maxOpenPositions: 3,
    },
    latestQuotes: [],
    activity: [],
    startedAt: null,
    lastScanAt: null,
    haltReason: null,
    ...overrides,
  };
}

const position = {
  symbol: 'BTCUSDT',
  entryPrice: 100,
  currentPrice: 94,
  baseQuantity: 1,
  quoteAmount: 100,
  openedAt: '2026-08-10T07:00:00.000Z',
  unrealizedPnl: -6,
  unrealizedPnlPercent: -6,
};
