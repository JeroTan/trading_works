import { describe, expect, it } from 'vitest';

import { createManualTradeProposalBook } from './manual-trade-proposal-book';

describe('ManualTradeProposalBook', () => {
  it('prepares an exact coin conversion without creating an Order', () => {
    const book = createManualTradeProposalBook({
      now: () => new Date('2026-08-11T06:00:00.000Z'),
      createId: () => 'proposal-1',
    });

    const proposal = book.prepare({ fromAsset: ' usdt ', toAsset: 'btc', amount: '5.25' });

    expect(proposal).toEqual({
      id: 'proposal-1',
      status: 'needs-confirmation',
      action: 'buy',
      fromAsset: 'USDT',
      toAsset: 'BTC',
      amount: { kind: 'exact', value: 5.25 },
      createdAt: '2026-08-11T06:00:00.000Z',
      expiresAt: '2026-08-11T06:02:00.000Z',
    });
    expect(book.get('proposal-1')).toEqual(proposal);
  });

  it('recognizes all-in wording and requires confirmation before expiry', () => {
    let current = new Date('2026-08-11T06:00:00.000Z');
    const book = createManualTradeProposalBook({ now: () => current, createId: () => 'proposal-2' });

    const proposal = book.prepare({ fromAsset: 'USDT', toAsset: 'BTC', amount: 'all in' });
    expect(proposal.amount).toEqual({ kind: 'all' });
    expect(book.confirm(proposal.id).status).toBe('confirmed');
    expect(() => book.cancel(proposal.id)).toThrow('already confirmed');

    current = new Date('2026-08-11T07:00:00.000Z');
    const expired = book.prepare({ fromAsset: 'BTC', toAsset: 'USDT', amount: '100%' });
    current = new Date('2026-08-11T07:02:00.000Z');
    expect(() => book.confirm(expired.id)).toThrow('expired');
  });
});
