import { describe, expect, it, vi } from 'vitest';

import { BinanceTestnetExecutionAdapter } from './binance-testnet-execution';
import { InMemoryOrderIntentRepository } from './in-memory-order-intent-repository';

describe('BinanceTestnetExecutionAdapter', () => {
  it('requires both Binance Spot Testnet credentials', () => {
    expect(() => new BinanceTestnetExecutionAdapter({ apiKey: '', apiSecret: 'secret' })).toThrow(
      'Binance Spot Testnet credentials are required.',
    );
    expect(() => new BinanceTestnetExecutionAdapter({ apiKey: 'key', apiSecret: '' })).toThrow(
      'Binance Spot Testnet credentials are required.',
    );
  });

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

  it('uses quote amount for buys and base quantity for sells', async () => {
    const requests: Array<{ headers: HeadersInit | undefined; body: URLSearchParams }> = [];
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({ headers: init?.headers, body: init?.body as URLSearchParams });
      return orderResponse(requests.length === 1 ? 'BUY' : 'SELL');
    });
    let clientOrder = 0;
    const adapter = new BinanceTestnetExecutionAdapter({
      apiKey: 'key',
      apiSecret: 'secret',
      fetch: fetcher,
      now: fixedNow,
      createClientOrderId: () => `tw-order-${++clientOrder}`,
    });

    await adapter.placeOrder({ side: 'buy', symbol: 'btcusdt', quoteAmount: 25, referencePrice: 50 });
    await adapter.placeOrder({ side: 'sell', symbol: 'btcusdt', baseQuantity: 0.5, referencePrice: 50 });

    expect(requests[0].body.get('symbol')).toBe('BTCUSDT');
    expect(requests[0].body.get('quoteOrderQty')).toBe('25');
    expect(requests[0].body.has('quantity')).toBe(false);
    expect(requests[1].body.get('quantity')).toBe('0.5');
    expect(requests[1].body.has('quoteOrderQty')).toBe(false);
    expect(requests[0].body.get('signature')).toMatch(/^[a-f0-9]{64}$/);
    expect(requests[0].headers).toMatchObject({ 'X-MBX-APIKEY': 'key' });
  });

  it('clears a deterministic rejected order so Operator can retry', async () => {
    let postCount = 0;
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method !== 'POST') throw new Error('Unexpected reconciliation request.');
      postCount += 1;
      return postCount === 1
        ? new Response('{"code":-1013,"msg":"Invalid quantity."}', { status: 400 })
        : orderResponse();
    });
    const adapter = new BinanceTestnetExecutionAdapter({
      apiKey: 'key',
      apiSecret: 'secret',
      fetch: fetcher,
      now: fixedNow,
    });
    const request = { side: 'buy' as const, symbol: 'BTCUSDT', quoteAmount: 25, referencePrice: 50 };

    await expect(adapter.placeOrder(request)).rejects.toThrow('order failed (400)');
    await expect(adapter.placeOrder(request)).resolves.toMatchObject({ side: 'buy', symbol: 'BTCUSDT' });
    expect(postCount).toBe(2);
  });

  it('does not create an Order Fill from an unfilled exchange response', async () => {
    const adapter = new BinanceTestnetExecutionAdapter({
      apiKey: 'key',
      apiSecret: 'secret',
      fetch: async () => orderResponse('BUY', { executedQty: '0', cummulativeQuoteQty: '0' }),
      now: fixedNow,
    });

    await expect(
      adapter.placeOrder({ side: 'buy', symbol: 'BTCUSDT', quoteAmount: 25, referencePrice: 50 }),
    ).rejects.toThrow('is not filled yet.');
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

  it('reconciles a durable ambiguous Order Intent after adapter restart', async () => {
    const intentRepository = new InMemoryOrderIntentRepository();
    const first = new BinanceTestnetExecutionAdapter({
      apiKey: 'key',
      apiSecret: 'secret',
      intentRepository,
      intentScope: 'testnet',
      createClientOrderId: () => 'tw-order-restart',
      now: fixedNow,
      fetch: async (_input, init) => init?.method === 'POST'
        ? Promise.reject(new TypeError('socket closed'))
        : new Response('{"code":-2013,"msg":"Order does not exist."}', { status: 400 }),
    });
    await expect(
      first.placeOrder({ side: 'buy', symbol: 'BTCUSDT', quoteAmount: 100, referencePrice: 50 }),
    ).rejects.toThrow('outcome is unknown');

    const restored = new BinanceTestnetExecutionAdapter({
      apiKey: 'key',
      apiSecret: 'secret',
      intentRepository,
      intentScope: 'testnet',
      now: fixedNow,
      fetch: async () => orderResponse(),
    });
    const fills = await restored.reconcilePending();

    expect(fills).toEqual([expect.objectContaining({ intentId: 'tw-order-restart', symbol: 'BTCUSDT' })]);
    restored.acknowledgeFill(fills[0]!);
    expect(intentRepository.listOrderIntents('testnet')).toEqual([]);
  });
});

const fixedNow = () => new Date('2026-08-10T07:00:00.000Z');

const orderResponse = (
  side: 'BUY' | 'SELL' = 'BUY',
  overrides: Partial<{ executedQty: string; cummulativeQuoteQty: string }> = {},
) =>
  new Response(
    JSON.stringify({
      orderId: 42,
      symbol: 'BTCUSDT',
      side,
      transactTime: fixedNow().getTime(),
      executedQty: overrides.executedQty ?? '2',
      cummulativeQuoteQty: overrides.cummulativeQuoteQty ?? '100',
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
