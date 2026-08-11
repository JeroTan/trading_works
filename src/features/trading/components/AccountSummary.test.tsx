// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { AccountObservation } from '../types';
import { AccountSummary } from './AccountSummary';

afterEach(cleanup);

describe('AccountSummary', () => {
  it('shows exact real Binance balances and positive session revenue', () => {
    render(
      <AccountSummary
        account={connectedAccount}
        formatDisplay={(value) => `$${value.toFixed(2)}`}
        managedPositionValueUsdt={2.5}
        sessionPnl={1.25}
        returnPercent={6.25}
        startedAt="2026-08-10T08:00:00.000Z"
      />,
    );

    expect(screen.getByText('Your money now')).toBeTruthy();
    expect(screen.getByText('$14.85')).toBeTruthy();
    expect(screen.getByText('Cash $12.35 · Coins held $2.50')).toBeTruthy();
    expect(screen.getByText('Money ready to trade')).toBeTruthy();
    expect(screen.getByText('12.34567890 USDT')).toBeTruthy();
    expect(screen.getByText('0.00000000 USDT')).toBeTruthy();
    expect(screen.getByText('Profit or loss since start')).toBeTruthy();
    expect(screen.getByText('+$1.25').classList.contains('text-positive')).toBe(true);
    expect(screen.getByText('Profit: up +6.25% since start')).toBeTruthy();
    expect(screen.queryByText(/1,000/)).toBeNull();
    expect(screen.queryByText('App mainnet mode')).toBeNull();
  });

  it('explains when real balance cannot be refreshed', () => {
    render(
      <AccountSummary
        account={{
          status: 'unavailable',
          environment: 'binance-mainnet',
          observedAt: null,
          spotUsdt: null,
          spotAvailableUsdt: null,
          fundingUsdt: null,
          totalUsdt: null,
          nonUsdtSpotAssetCount: null,
          safeguards: null,
          error: 'Invalid API-key, IP, or permissions for action.',
        }}
        formatDisplay={(value) => `$${value.toFixed(2)}`}
        managedPositionValueUsdt={0}
        sessionPnl={0}
        returnPercent={0}
        startedAt={null}
      />,
    );

    expect(screen.getByRole('alert').textContent).toContain('Invalid API-key, IP, or permissions for action.');
  });

  it('shows negative revenue with a sign, direction text, and negative tone', () => {
    render(
      <AccountSummary
        account={connectedAccount}
        formatDisplay={(value) => `$${value.toFixed(2)}`}
        managedPositionValueUsdt={0}
        sessionPnl={-0.5}
        returnPercent={-2.5}
        startedAt="2026-08-10T08:00:00.000Z"
      />,
    );

    expect(screen.getByText('−$0.50').classList.contains('text-negative')).toBe(true);
    expect(screen.getByText('Loss: down −2.50% since start')).toBeTruthy();
  });

  it('explains when session revenue tracking has not started', () => {
    render(
      <AccountSummary
        account={connectedAccount}
        formatDisplay={(value) => `$${value.toFixed(2)}`}
        managedPositionValueUsdt={0}
        sessionPnl={0}
        returnPercent={0}
        startedAt={null}
      />,
    );

    expect(screen.getByText('$0.00').classList.contains('text-ink')).toBe(true);
    expect(screen.getByText('Tracking starts with automatic trading')).toBeTruthy();
  });
});

const connectedAccount: Extract<AccountObservation, { status: 'connected' }> = {
  status: 'connected',
  environment: 'binance-mainnet',
  observedAt: '2026-08-10T08:00:00.000Z',
  spotUsdt: 0,
  spotAvailableUsdt: 0,
  fundingUsdt: 12.3456789,
  totalUsdt: 12.3456789,
  nonUsdtSpotAssetCount: 0,
  safeguards: {
    ipRestricted: true,
    readingEnabled: true,
    spotTradingEnabled: true,
    withdrawalsEnabled: false,
    transfersEnabled: false,
  },
  error: null,
};
