// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { TradingSnapshot } from '@/features/trading/types';

import { PerformanceWorkspace } from './PerformanceWorkspace';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('PerformanceWorkspace', () => {
  it('loads Session state without invoking trading controls', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input);
      const payload = path === '/api/currency/rates'
        ? { rates: { USDT: 1, USD: 1, PHP: 60 } }
        : snapshot();
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetcher);

    render(<PerformanceWorkspace />);

    expect(await screen.findByRole('heading', { name: 'Session revenue' })).toBeTruthy();
    expect(screen.getByRole('status', { name: 'Session unchanged' })).toBeTruthy();
    await waitFor(() => expect(fetcher).toHaveBeenCalled());
    const requestedPaths = fetcher.mock.calls.map(([input]) => String(input));
    expect(requestedPaths).toContain('/api/trading/session');
    expect(requestedPaths).not.toContain('/api/trading/control');
  });
});

function snapshot(): TradingSnapshot {
  return {
    status: 'paused',
    executionMode: 'mainnet-live',
    account: null,
    cashBalance: 21.04,
    equity: 21.04,
    startingEquity: 21.04,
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
  };
}
