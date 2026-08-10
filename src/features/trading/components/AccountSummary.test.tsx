// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { AccountObservation } from '../types';
import { AccountSummary } from './AccountSummary';

afterEach(cleanup);

describe('AccountSummary', () => {
  it('shows exact real Binance balances and read-only safeguards', () => {
    render(<AccountSummary account={connectedAccount} formatDisplay={(value) => `$${value.toFixed(2)}`} />);

    expect(screen.getAllByText('12.34567890 USDT')).toHaveLength(2);
    expect(screen.getByText('0.00000000 USDT')).toBeTruthy();
    expect(screen.getByText('Withdrawals off')).toBeTruthy();
    expect(screen.queryByText(/1,000/)).toBeNull();
  });

  it('explains when real balance cannot be refreshed', () => {
    render(
      <AccountSummary
        account={{
          status: 'unavailable',
          environment: 'binance-mainnet',
          observedAt: null,
          spotUsdt: null,
          fundingUsdt: null,
          totalUsdt: null,
          safeguards: null,
          error: 'Invalid API-key, IP, or permissions for action.',
        }}
        formatDisplay={(value) => `$${value.toFixed(2)}`}
      />,
    );

    expect(screen.getByRole('alert').textContent).toContain('Invalid API-key, IP, or permissions for action.');
  });
});

const connectedAccount: AccountObservation = {
  status: 'connected',
  environment: 'binance-mainnet',
  observedAt: '2026-08-10T08:00:00.000Z',
  spotUsdt: 0,
  fundingUsdt: 12.3456789,
  totalUsdt: 12.3456789,
  safeguards: {
    ipRestricted: true,
    readingEnabled: true,
    spotTradingEnabled: true,
    withdrawalsEnabled: false,
    transfersEnabled: false,
  },
  error: null,
};
