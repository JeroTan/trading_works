import { describe, expect, it, vi } from 'vitest';

import { BinanceTestnetExecutionAdapter } from './binance-testnet-execution';

describe('BinanceTestnetExecutionAdapter', () => {
  it('submits a stable client order id with each signed order', async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => orderResponse());
    const adapter = new BinanceTestnetExecutionAdapter({
      apiKey: 'key',
      apiSecret: 'secret',
      fetch: fetcher,
      now: fixedNow,
      createClientOrderId: () => 'tw-order-1',
    });

    await adapter.placeOrder({ side: 'buy', symbol: 'BTCUSDT', quoteAmount: 100, referencePrice: 50 });

    const body = fetcher.mock.calls[0][1]?.body as URLSearchParams;
    expect(body.get('newClientOrderId')).toBe('tw-order-1');
  });

  it('reconciles an ambiguous order before allowing a retry', async () => {
    let postCount = 0;
    let queryCount = 0;
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        postCount += 1;
        throw new TypeError('socket closed');
      }
      queryCount += 1;
      return queryCount === 1
        ? new Response('{"code":-2013,"msg":"Order does not exist."}', { status: 400 })
        : orderResponse();
    });
    const adapter = new BinanceTestnetExecutionAdapter({
      apiKey: 'key',
      apiSecret: 'secret',
      fetch: fetcher,
      now: fixedNow,
      createClientOrderId: () => 'tw-order-ambiguous',
    });
    const request = { side: 'buy' as const, symbol: 'BTCUSDT', quoteAmount: 100, referencePrice: 50 };

    await expect(adapter.placeOrder(request)).rejects.toThrow('outcome is unknown');
    await expect(adapter.reconcilePending()).resolves.toEqual([
      expect.objectContaining({ id: '42', symbol: 'BTCUSDT' }),
    ]);
    expect(postCount).toBe(1);
    expect(queryCount).toBe(2);
  });

  it('retains a missing ambiguous order through reconciliation grace', async () => {
    let nowMs = fixedNow().getTime();
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') throw new TypeError('socket closed');
      return new Response('{"code":-2013,"msg":"Order does not exist."}', { status: 400 });
    });
    const adapter = new BinanceTestnetExecutionAdapter({
      apiKey: 'key',
      apiSecret: 'secret',
      fetch: fetcher,
      now: () => new Date(nowMs),
      createClientOrderId: () => 'tw-order-grace',
    });

    await expect(
      adapter.placeOrder({ side: 'buy', symbol: 'BTCUSDT', quoteAmount: 100, referencePrice: 50 }),
    ).rejects.toThrow('outcome is unknown');
    await expect(adapter.reconcilePending()).rejects.toThrow('reconciliation grace');
    nowMs += 31_000;
    await expect(adapter.reconcilePending()).resolves.toEqual([]);
  });
});

const fixedNow = () => new Date('2026-08-10T07:00:00.000Z');

const orderResponse = () =>
  new Response(
    JSON.stringify({
      orderId: 42,
      symbol: 'BTCUSDT',
      side: 'BUY',
      transactTime: fixedNow().getTime(),
      executedQty: '2',
      cummulativeQuoteQty: '100',
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
