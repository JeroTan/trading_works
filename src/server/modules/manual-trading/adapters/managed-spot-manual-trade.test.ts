import { describe, expect, it } from 'vitest';

import { ManagedSpotManualTradeAdapter } from './managed-spot-manual-trade';
import type { ManualTradeProposal } from '../domain/manual-trade-proposal';
import type { ManualOrderRequest } from '../../trading/ports/execution';

describe('ManagedSpotManualTradeAdapter', () => {
  it('maps a confirmed USDT-to-BTC proposal to one managed Spot buy', async () => {
    const requests: ManualOrderRequest[] = [];
    const adapter = new ManagedSpotManualTradeAdapter({
      executeManualOrder: async (request) => {
        requests.push(request);
        return {
          id: 'order-7', side: 'buy', symbol: 'BTCUSDT', quoteAmount: 10, baseQuantity: 0.0002,
          price: 50_000, filledAt: '2026-08-11T06:01:00.000Z',
        };
      },
    });

    const result = await adapter.execute(proposal({
      action: 'buy', fromAsset: 'USDT', toAsset: 'BTC', amount: { kind: 'all' },
    }));

    expect(requests).toEqual([{ side: 'buy', symbol: 'BTCUSDT', quoteAmount: 'all' }]);
    expect(result).toEqual({
      orderId: 'order-7', symbol: 'BTCUSDT', side: 'buy',
      spentAsset: 'USDT', spentAmount: 10, receivedAsset: 'BTC', receivedAmount: 0.0002,
      price: 50_000, filledAt: '2026-08-11T06:01:00.000Z',
    });
  });

  it('blocks a real order when Binance account safety checks fail', async () => {
    const requests: ManualOrderRequest[] = [];
    const adapter = new ManagedSpotManualTradeAdapter({
      snapshot: () => ({
        executionMode: 'mainnet-live', status: 'paused', startedAt: '2026-08-11T05:00:00.000Z',
        positions: [],
      }),
      synchronizeCashBalance: () => undefined,
      executeManualOrder: async (request) => {
        requests.push(request);
        throw new Error('must not execute');
      },
    }, {
      observe: async () => ({
        status: 'connected', environment: 'binance-mainnet', observedAt: '2026-08-11T06:00:00.000Z',
        spotUsdt: 20, spotAvailableUsdt: 20, fundingUsdt: 0, totalUsdt: 20,
        nonUsdtSpotAssetCount: 0, error: null,
        safeguards: {
          ipRestricted: true, readingEnabled: true, spotTradingEnabled: true,
          withdrawalsEnabled: true, transfersEnabled: false,
        },
      }),
    });

    await expect(adapter.execute(proposal({}))).rejects.toThrow('Disable Binance withdrawals and transfers');
    expect(requests).toEqual([]);
  });

  it('maps an exact BTC-to-USDT proposal to one managed Spot sell', async () => {
    const requests: ManualOrderRequest[] = [];
    const adapter = new ManagedSpotManualTradeAdapter({
      executeManualOrder: async (request) => {
        requests.push(request);
        return {
          id: 'order-sell-1', side: 'sell', symbol: 'BTCUSDT', quoteAmount: 5,
          baseQuantity: 0.0001, price: 50_000, filledAt: '2026-08-11T06:01:00.000Z',
        };
      },
    });

    const result = await adapter.execute(proposal({
      action: 'sell', fromAsset: 'BTC', toAsset: 'USDT', amount: { kind: 'exact', value: 0.0001 },
    }));

    expect(requests).toEqual([{ side: 'sell', symbol: 'BTCUSDT', baseQuantity: 0.0001 }]);
    expect(result).toMatchObject({
      side: 'sell', spentAsset: 'BTC', spentAmount: 0.0001,
      receivedAsset: 'USDT', receivedAmount: 5,
    });
  });
});

function proposal(overrides: Partial<ManualTradeProposal>): ManualTradeProposal {
  return {
    id: 'proposal-7', status: 'needs-confirmation', action: 'buy', fromAsset: 'USDT', toAsset: 'BTC',
    amount: { kind: 'exact', value: 10 }, createdAt: '2026-08-11T06:00:00.000Z',
    expiresAt: '2026-08-11T06:02:00.000Z', ...overrides,
  };
}
