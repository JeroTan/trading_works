// @vitest-environment jsdom

import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AUTOMATION_PREFERENCE_TTL_MS,
  readAutomationPreference,
  writeAutomationPreference,
} from '../automation-preference';
import type { TradingSnapshot } from '../types';
import { useTradingWorkspace } from './use-trading-workspace';

beforeEach(() => localStorage.clear());

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('useTradingWorkspace automation restoration', () => {
  it('starts paused with no cached preference', async () => {
    const fetch = installApi(pausedSnapshot());

    const { result } = renderHook(() => useTradingWorkspace());

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.snapshot?.status).toBe('paused');
    expect(controlRequests(fetch)).toHaveLength(0);
  });

  it('restores a recent running preference after reload', async () => {
    writeAutomationPreference(true);
    const fetch = installApi(pausedSnapshot());

    const { result } = renderHook(() => useTradingWorkspace());

    await waitFor(() => expect(result.current.snapshot?.status).toBe('running'));
    expect(controlRequests(fetch)).toHaveLength(1);
  });

  it('does not restore an expired running preference into a paused runtime', async () => {
    writeAutomationPreference(true, Date.now() - AUTOMATION_PREFERENCE_TTL_MS);
    const fetch = installApi(pausedSnapshot());

    const { result } = renderHook(() => useTradingWorkspace());

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.snapshot?.status).toBe('paused');
    expect(controlRequests(fetch)).toHaveLength(0);
    expect(readAutomationPreference()).toBeNull();
  });

  it('keeps an already-running runtime running when its cache reaches expiry', async () => {
    writeAutomationPreference(true, Date.now() - AUTOMATION_PREFERENCE_TTL_MS);
    const fetch = installApi(pausedSnapshot({ status: 'running', startedAt: new Date().toISOString() }));

    const { result } = renderHook(() => useTradingWorkspace());

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.snapshot?.status).toBe('running');
    expect(controlRequests(fetch)).toHaveLength(0);
    expect(readAutomationPreference()?.enabled).toBe(true);
  });
});

function installApi(session: TradingSnapshot) {
  const fetch = vi.fn(async (input: string | URL | Request) => {
    const path = String(input);
    if (path === '/api/trading/session') return Response.json(session);
    if (path === '/api/trading/control') return Response.json({ ...session, status: 'running', startedAt: new Date().toISOString() });
    if (path.startsWith('/api/market/watch')) return Response.json({ quotes: [] });
    if (path.startsWith('/api/market/candles')) return Response.json({ symbol: 'BTCUSDT', interval: '1m', candles: [] });
    return Response.json({ error: `Unexpected request: ${path}` }, { status: 500 });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

function controlRequests(fetch: ReturnType<typeof vi.fn>) {
  return fetch.mock.calls.filter(([path, init]) => path === '/api/trading/control' && init?.method === 'POST');
}

function pausedSnapshot(overrides: Partial<TradingSnapshot> = {}): TradingSnapshot {
  return {
    status: 'paused',
    executionMode: 'paper',
    account: null,
    cashBalance: 1_000,
    equity: 1_000,
    startingEquity: 1_000,
    realizedPnl: 0,
    returnPercent: 0,
    positions: [],
    configuration: {
      lossLimitPercent: 5,
      autoUniverse: true,
      watchlist: ['BTCUSDT'],
      payoutDestination: 'binance',
      positionSizingMode: 'fixed',
      orderSize: 100,
      momentumTriggerPercent: 3,
      lookbackMinutes: 5,
      recheckInterval: 10,
      stopLossPercent: 3,
      takeProfitPercent: 6,
      trailingStopEnabled: true,
      trailingStopPercent: 0.4,
      trailingTakeProfitStepPercent: 0.1,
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
