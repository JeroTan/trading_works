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

  it('recognizes all-in wording and requires confirmation before expiry', async () => {
    let current = new Date('2026-08-11T06:00:00.000Z');
    const book = createManualTradeProposalBook({
      now: () => current,
      createId: () => 'proposal-2',
      execute: async () => ({
        orderId: 'order-2', symbol: 'BTCUSDT', side: 'buy', spentAsset: 'USDT', spentAmount: 10,
        receivedAsset: 'BTC', receivedAmount: 0.0002, price: 50_000, filledAt: current.toISOString(),
      }),
    });

    const proposal = book.prepare({ fromAsset: 'USDT', toAsset: 'BTC', amount: 'all in' });
    expect(proposal.amount).toEqual({ kind: 'all' });
    expect((await book.confirm(proposal.id)).status).toBe('filled');
    expect(() => book.cancel(proposal.id)).toThrow('already filled');

    current = new Date('2026-08-11T07:00:00.000Z');
    const expired = book.prepare({ fromAsset: 'BTC', toAsset: 'USDT', amount: '100%' });
    current = new Date('2026-08-11T07:02:00.000Z');
    await expect(book.confirm(expired.id)).rejects.toThrow('expired');
  });

  it('executes exactly once only after operator confirmation', async () => {
    const executions: string[] = [];
    const book = createManualTradeProposalBook({
      createId: () => 'proposal-live-1',
      execute: async (proposal) => {
        executions.push(proposal.id);
        return {
          orderId: 'binance-42',
          symbol: 'BTCUSDT',
          side: 'buy',
          spentAsset: 'USDT',
          spentAmount: 10,
          receivedAsset: 'BTC',
          receivedAmount: 0.0002,
          price: 50_000,
          filledAt: '2026-08-11T06:01:00.000Z',
        };
      },
    });
    const proposal = book.prepare({ fromAsset: 'USDT', toAsset: 'BTC', amount: 10 });

    expect(executions).toEqual([]);
    const filled = await book.confirm(proposal.id);

    expect(executions).toEqual(['proposal-live-1']);
    expect(filled).toMatchObject({
      status: 'filled',
      execution: { orderId: 'binance-42', symbol: 'BTCUSDT', side: 'buy' },
    });
    await expect(book.confirm(proposal.id)).rejects.toThrow('already filled');
  });

  it('makes a failed confirmation terminal so retry cannot duplicate an order', async () => {
    let attempts = 0;
    const book = createManualTradeProposalBook({
      createId: () => 'proposal-failed-1',
      execute: async () => {
        attempts += 1;
        throw new Error('Binance rejected the order.');
      },
    });
    const proposal = book.prepare({ fromAsset: 'USDT', toAsset: 'BTC', amount: 10 });

    const failed = await book.confirm(proposal.id);

    expect(failed).toMatchObject({ status: 'failed', failure: 'Binance rejected the order.' });
    await expect(book.confirm(proposal.id)).rejects.toThrow('already failed');
    expect(attempts).toBe(1);
  });
});
