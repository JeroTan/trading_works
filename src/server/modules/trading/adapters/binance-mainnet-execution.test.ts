import { describe, expect, it, vi } from 'vitest';

import { BinanceMainnetExecutionAdapter } from './binance-mainnet-execution';

describe('BinanceMainnetExecutionAdapter', () => {
  it('rejects a buy above hard live Order limit before contacting Binance', async () => {
    const fetcher = vi.fn();
    const adapter = new BinanceMainnetExecutionAdapter({
      apiKey: 'key',
      apiSecret: 'secret',
      maxBuyQuoteAmount: 10,
      fetch: fetcher,
    });

    await expect(
      adapter.placeOrder({ side: 'buy', symbol: 'BTCUSDT', quoteAmount: 10.01, referencePrice: 50_000 }),
    ).rejects.toThrow('exceeds live Order limit of 10.00 USDT');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('submits a signed mainnet MARKET buy using capped USDT quote amount', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) =>
      String(input).includes('/api/v3/exchangeInfo?')
        ? exchangeInfoResponse()
        : String(input).endsWith('/api/v3/time')
          ? new Response(JSON.stringify({ serverTime: 1_786_348_800_123 }), { status: 200 })
          : orderResponse('BUY'));
    const adapter = new BinanceMainnetExecutionAdapter({
      apiKey: 'key',
      apiSecret: 'secret',
      maxBuyQuoteAmount: 10,
      fetch: fetcher,
      now: fixedNow,
      createClientOrderId: () => 'tw-live-1',
    });

    await adapter.placeOrder({ side: 'buy', symbol: 'btcusdt', quoteAmount: 10, referencePrice: 50_000 });

    expect(fetcher.mock.calls[0][0]).toContain('/api/v3/exchangeInfo?');
    expect(fetcher.mock.calls[1][0]).toBe('https://api.binance.com/api/v3/time');
    expect(fetcher.mock.calls[2][0]).toBe('https://api.binance.com/api/v3/order');
    const body = fetcher.mock.calls[2][1]?.body as URLSearchParams;
    expect(body.get('symbol')).toBe('BTCUSDT');
    expect(body.get('side')).toBe('BUY');
    expect(body.get('quoteOrderQty')).toBe('10');
    expect(body.get('newClientOrderId')).toBe('tw-live-1');
    expect(body.get('timestamp')).toBe('1786348800123');
    expect(body.get('signature')).toMatch(/^[a-f0-9]{64}$/);
  });

  it('returns net received assets after Binance commissions', async () => {
    let requestCount = 0;
    const adapter = new BinanceMainnetExecutionAdapter({
      apiKey: 'key',
      apiSecret: 'secret',
      maxBuyQuoteAmount: 10,
      fetch: async (input) => {
        if (String(input).endsWith('/api/v3/time')) {
          return new Response(JSON.stringify({ serverTime: fixedNow().getTime() }), { status: 200 });
        }
        if (String(input).includes('/api/v3/exchangeInfo?')) {
          return exchangeInfoResponse({ minQty: '0.00000001', stepSize: '0.00000001' });
        }
        return requestCount++ === 0
          ? orderResponse('BUY', {
            executedQty: '0.0002',
            cummulativeQuoteQty: '10',
            fills: [{ price: '50000', qty: '0.0002', commission: '0.0000002', commissionAsset: 'BTC' }],
          })
          : orderResponse('SELL', {
            executedQty: '0.0001998',
            cummulativeQuoteQty: '10.5',
            fills: [{ price: '52552.55255255', qty: '0.0001998', commission: '0.0105', commissionAsset: 'USDT' }],
          });
      },
      now: fixedNow,
    });

    const buy = await adapter.placeOrder({ side: 'buy', symbol: 'BTCUSDT', quoteAmount: 10, referencePrice: 50_000 });
    const sell = await adapter.placeOrder({ side: 'sell', symbol: 'BTCUSDT', baseQuantity: buy.baseQuantity, referencePrice: 52_500 });

    expect(buy.baseQuantity).toBe(0.0001998);
    expect(sell.quoteAmount).toBe(10.4895);
  });

  it('rounds live sell quantity down to Binance MARKET_LOT_SIZE step', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      if (String(input).endsWith('/api/v3/time')) {
        return new Response(JSON.stringify({ serverTime: fixedNow().getTime() }), { status: 200 });
      }
      if (String(input).includes('/api/v3/exchangeInfo?')) {
        return exchangeInfoResponse({ minQty: '0.00001000', stepSize: '0.00001000' });
      }
      return orderResponse('SELL', { executedQty: '0.00019', cummulativeQuoteQty: '10' });
    });
    const adapter = new BinanceMainnetExecutionAdapter({
      apiKey: 'key',
      apiSecret: 'secret',
      maxBuyQuoteAmount: 10,
      fetch: fetcher,
      now: fixedNow,
    });

    await adapter.placeOrder({ side: 'sell', symbol: 'BTCUSDT', baseQuantity: 0.0001998, referencePrice: 52_500 });

    const orderCall = fetcher.mock.calls.find((call) => call[1]?.method === 'POST');
    const body = orderCall?.[1]?.body as URLSearchParams;
    expect(body.get('quantity')).toBe('0.00019');
  });

  it('rejects a live buy below Binance minimum notional before signing an Order', async () => {
    const fetcher = vi.fn(async () => exchangeInfoResponse({ minNotional: '12' }));
    const adapter = new BinanceMainnetExecutionAdapter({
      apiKey: 'key',
      apiSecret: 'secret',
      maxBuyQuoteAmount: 20,
      fetch: fetcher,
      now: fixedNow,
    });

    await expect(
      adapter.placeOrder({ side: 'buy', symbol: 'BTCUSDT', quoteAmount: 10, referencePrice: 50_000 }),
    ).rejects.toThrow('minimum notional of 12 USDT');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

const fixedNow = () => new Date('2026-08-10T08:00:00.000Z');

function orderResponse(
  side: 'BUY' | 'SELL',
  overrides: Partial<{
    executedQty: string;
    cummulativeQuoteQty: string;
    fills: Array<{ price: string; qty: string; commission: string; commissionAsset: string }>;
  }> = {},
) {
  return new Response(JSON.stringify({
    orderId: side === 'BUY' ? 101 : 102,
    symbol: 'BTCUSDT',
    side,
    transactTime: fixedNow().getTime(),
    executedQty: overrides.executedQty ?? '0.0002',
    cummulativeQuoteQty: overrides.cummulativeQuoteQty ?? '10',
    fills: overrides.fills ?? [],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

function exchangeInfoResponse(overrides: Partial<{
  minQty: string;
  maxQty: string;
  stepSize: string;
  minNotional: string;
}> = {}) {
  return new Response(JSON.stringify({
    symbols: [{
      symbol: 'BTCUSDT',
      status: 'TRADING',
      quoteAsset: 'USDT',
      isSpotTradingAllowed: true,
      quoteOrderQtyMarketAllowed: true,
      orderTypes: ['MARKET'],
      filters: [
        {
          filterType: 'MARKET_LOT_SIZE',
          minQty: overrides.minQty ?? '0.00000001',
          maxQty: overrides.maxQty ?? '100',
          stepSize: overrides.stepSize ?? '0.00000001',
        },
        { filterType: 'MIN_NOTIONAL', minNotional: overrides.minNotional ?? '10' },
      ],
    }],
  }), { status: 200 });
}
