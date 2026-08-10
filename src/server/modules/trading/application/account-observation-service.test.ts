import { describe, expect, it } from 'vitest';

import { createAccountObservationService } from './account-observation-service';

describe('AccountObservationService', () => {
  it('marks a successful Binance mainnet observation as connected', async () => {
    const service = createAccountObservationService({
      observe: async () => ({
        environment: 'binance-mainnet',
        observedAt: '2026-08-10T08:00:00.000Z',
        spotUsdt: 5,
        spotAvailableUsdt: 4,
        fundingUsdt: 2,
        totalUsdt: 7,
        nonUsdtSpotAssetCount: 0,
        safeguards: {
          ipRestricted: true,
          readingEnabled: true,
          spotTradingEnabled: true,
          withdrawalsEnabled: false,
          transfersEnabled: false,
        },
      }),
    });

    await expect(service.observe()).resolves.toMatchObject({
      status: 'connected',
      environment: 'binance-mainnet',
      totalUsdt: 7,
    });
  });

  it('returns a recoverable unavailable state when Binance rejects the read', async () => {
    const service = createAccountObservationService({
      observe: async () => Promise.reject(new Error('Binance HTTP 401.')),
    });

    await expect(service.observe()).resolves.toEqual({
      status: 'unavailable',
      environment: 'binance-mainnet',
      observedAt: null,
      spotUsdt: null,
      spotAvailableUsdt: null,
      fundingUsdt: null,
      totalUsdt: null,
      nonUsdtSpotAssetCount: null,
      safeguards: null,
      error: 'Binance HTTP 401.',
    });
  });
});
