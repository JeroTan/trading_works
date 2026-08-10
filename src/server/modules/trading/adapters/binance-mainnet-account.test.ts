import { describe, expect, it, vi } from 'vitest';

import { BinanceMainnetAccountAdapter } from './binance-mainnet-account';

describe('BinanceMainnetAccountAdapter', () => {
  it('observes real Spot and Funding USDT with API safeguards', async () => {
    const fetcher = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/api/v3/time')) return json({ serverTime: 1_786_348_119_000 });
      if (url.includes('/api/v3/account?')) {
        return json({
          balances: [
            { asset: 'BTC', free: '0.001', locked: '0' },
            { asset: 'USDT', free: '1.25000000', locked: '0.50000000' },
          ],
        });
      }
      if (url.endsWith('/sapi/v1/asset/get-funding-asset')) {
        return json([
          { asset: 'USDT', free: '0.75000000', locked: '0.25000000', freeze: '0', withdrawing: '0' },
        ]);
      }
      if (url.includes('/sapi/v1/account/apiRestrictions?')) {
        return json({
          ipRestrict: true,
          enableReading: true,
          enableSpotAndMarginTrading: true,
          enableWithdrawals: false,
          enableInternalTransfer: false,
          permitsUniversalTransfer: false,
        });
      }
      return json({ code: -1, msg: 'Unexpected endpoint.' }, 404);
    });
    const account = new BinanceMainnetAccountAdapter({
      apiKey: 'mainnet-key',
      apiSecret: 'mainnet-secret',
      fetch: fetcher as typeof fetch,
      now: () => new Date('2026-08-10T08:00:00.000Z'),
    });

    await expect(account.observe()).resolves.toEqual({
      environment: 'binance-mainnet',
      observedAt: '2026-08-10T08:00:00.000Z',
      spotUsdt: 1.75,
      spotAvailableUsdt: 1.25,
      fundingUsdt: 1,
      totalUsdt: 2.75,
      nonUsdtSpotAssetCount: 1,
      safeguards: {
        ipRestricted: true,
        readingEnabled: true,
        spotTradingEnabled: true,
        withdrawalsEnabled: false,
        transfersEnabled: false,
      },
    });
    expect(JSON.stringify(await account.observe())).not.toContain('mainnet-secret');
  });

  it('reuses a fresh observation while the UI polls', async () => {
    let now = new Date('2026-08-10T08:00:00.000Z');
    const fetcher = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/api/v3/time')) return json({ serverTime: now.getTime() });
      if (url.includes('/api/v3/account?')) return json({ balances: [] });
      if (url.endsWith('/sapi/v1/asset/get-funding-asset')) return json([]);
      return json({
        ipRestrict: true,
        enableReading: true,
        enableSpotAndMarginTrading: true,
        enableWithdrawals: false,
      });
    });
    const account = new BinanceMainnetAccountAdapter({
      apiKey: 'mainnet-key',
      apiSecret: 'mainnet-secret',
      fetch: fetcher as typeof fetch,
      now: () => now,
    });

    await account.observe();
    now = new Date('2026-08-10T08:00:05.000Z');
    await account.observe();
    expect(fetcher).toHaveBeenCalledTimes(4);

    now = new Date('2026-08-10T08:00:16.000Z');
    await account.observe();
    expect(fetcher).toHaveBeenCalledTimes(8);
  });
});

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
