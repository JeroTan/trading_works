// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { TradingSnapshot } from '@/features/trading/types';
import type { PullbackResearchResponse } from '@/contracts/strategy-research';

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
        : path === '/api/strategy-research/pullback'
          ? researchSnapshot()
          : snapshot();
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetcher);

    render(<PerformanceWorkspace />);

    expect(await screen.findByRole('heading', { name: 'Profit or loss since start' })).toBeTruthy();
    expect(screen.getByRole('status', { name: 'No change since start' })).toBeTruthy();
    await waitFor(() => expect(fetcher).toHaveBeenCalled());
    const requestedPaths = fetcher.mock.calls.map(([input]) => String(input));
    expect(requestedPaths).toContain('/api/trading/session');
    expect(requestedPaths).toContain('/api/strategy-research/pullback');
    expect(requestedPaths).not.toContain('/api/trading/control');
  });

  it('keeps real trading results visible when the strategy test cannot load', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input);
      if (path === '/api/strategy-research/pullback') {
        return new Response(JSON.stringify({
          error: 'Strategy test could not load. Real trading was not changed. Try again.',
        }), { status: 503, headers: { 'Content-Type': 'application/json' } });
      }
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

    expect(await screen.findByRole('heading', { name: 'Profit or loss since start' })).toBeTruthy();
    expect(await screen.findByText('Strategy test could not load. Real trading was not changed. Try again.')).toBeTruthy();
    expect(fetcher.mock.calls.map(([input]) => String(input))).not.toContain('/api/trading/control');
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

function researchSnapshot(): PullbackResearchResponse {
  const metrics = (variant: 'basic' | 'activity') => ({
    variant,
    finishedTests: 0,
    openTests: 0,
    averageNetReturnPercent: 0,
    profitablePercent: 0,
    worstNetReturnPercent: 0,
    averageBestPointPercent: 0,
    averageWorstPointPercent: 0,
    observedDays: 0,
    qualifyingCoins: 0,
    medianCoinAveragePercent: 0,
    enoughResultsForReview: false,
  });
  return {
    enabled: true,
    mode: 'observation-only',
    strategyVersion: 'trend-pullback-v1',
    contextInterval: '1h',
    entryInterval: '15m',
    costBps: 30,
    lastEvaluationAt: null,
    lastError: null,
    variants: { basic: metrics('basic'), activity: metrics('activity') },
    recentTests: [],
    blockedReasonSummaries: [],
    latestDecisions: [],
  };
}
