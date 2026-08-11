// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TradeProposalCard } from './TradeProposalCard';

afterEach(cleanup);

describe('TradeProposalCard', () => {
  it('renders trusted proposal data with explicit accept and cancel actions', () => {
    const onResolve = vi.fn();
    render(<TradeProposalCard proposal={{
      id: 'p1', status: 'needs-confirmation', action: 'buy', fromAsset: 'USDT', toAsset: 'BTC',
      amount: { kind: 'all' }, createdAt: '2026-08-11T06:00:00.000Z', expiresAt: '2026-08-11T06:02:00.000Z',
    }} pending={false} onResolve={onResolve} />);

    expect(screen.getByText('All available USDT')).toBeTruthy();
    expect(screen.queryByText(/No Binance order will be sent/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Accept proposal' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel proposal' }));
    expect(onResolve).toHaveBeenNthCalledWith(1, 'confirm');
    expect(onResolve).toHaveBeenNthCalledWith(2, 'cancel');
  });

  it('shows Binance fill result after confirmation', () => {
    render(<TradeProposalCard proposal={{
      id: 'p2', status: 'filled', action: 'buy', fromAsset: 'USDT', toAsset: 'BTC',
      amount: { kind: 'exact', value: 10 }, createdAt: '2026-08-11T06:00:00.000Z',
      expiresAt: '2026-08-11T06:02:00.000Z',
      execution: {
        orderId: '42', symbol: 'BTCUSDT', side: 'buy', spentAsset: 'USDT', spentAmount: 10,
        receivedAsset: 'BTC', receivedAmount: 0.0002, price: 50_000,
        filledAt: '2026-08-11T06:01:00.000Z',
      },
    }} pending={false} onResolve={() => undefined} />);

    expect(screen.getByRole('status').textContent).toContain('Trade complete');
    expect(screen.getByRole('status').textContent).toContain('0.0002 BTC');
  });
});
