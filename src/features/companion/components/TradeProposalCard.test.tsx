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
    expect(screen.getByText(/No Binance order will be sent in this tool-only phase/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Accept proposal' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel proposal' }));
    expect(onResolve).toHaveBeenNthCalledWith(1, 'confirm');
    expect(onResolve).toHaveBeenNthCalledWith(2, 'cancel');
  });
});
