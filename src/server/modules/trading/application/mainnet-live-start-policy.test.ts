import { describe, expect, it } from 'vitest';

import type { AccountObservationState } from './account-observation-service';
import { assessMainnetLiveStart } from './mainnet-live-start-policy';

describe('assessMainnetLiveStart', () => {
  it('returns free Spot USDT when production safeguards and capital are ready', () => {
    expect(assessMainnetLiveStart({
      account: connectedAccount(),
      entryOrderSize: 10,
      freshProcess: true,
      trackedPositionCount: 0,
    })).toEqual({ ok: true, cashBalance: 25 });
  });

  it('blocks unsafe API permissions and insufficient Spot capital', () => {
    expect(assessMainnetLiveStart({
      account: connectedAccount({ safeguards: {
        ipRestricted: false,
        readingEnabled: true,
        spotTradingEnabled: true,
        withdrawalsEnabled: false,
        transfersEnabled: false,
      } }),
      entryOrderSize: 10,
      freshProcess: true,
      trackedPositionCount: 0,
    })).toEqual({ ok: false, reason: 'Enable Binance trusted-IP restriction before live trading.' });

    expect(assessMainnetLiveStart({
      account: connectedAccount({ spotUsdt: 5, spotAvailableUsdt: 5, totalUsdt: 5 }),
      entryOrderSize: 10,
      freshProcess: true,
      trackedPositionCount: 0,
    })).toEqual({ ok: false, reason: 'Live trading needs at least 10.00 free Spot USDT; available: 5.00000000 USDT.' });
  });

  it('blocks fresh process when Spot contains untracked crypto assets', () => {
    expect(assessMainnetLiveStart({
      account: connectedAccount({ nonUsdtSpotAssetCount: 2 }),
      entryOrderSize: 10,
      freshProcess: true,
      trackedPositionCount: 0,
    })).toEqual({
      ok: false,
      reason: 'Fresh live runtime found 2 non-USDT Spot assets. Use a dedicated empty Spot wallet or reconcile holdings first.',
    });
  });

  it('blocks restart when durable Positions do not match Spot holdings', () => {
    expect(assessMainnetLiveStart({
      account: connectedAccount({ nonUsdtSpotAssetCount: 2 }),
      entryOrderSize: 10,
      freshProcess: false,
      trackedPositionCount: 1,
    })).toEqual({
      ok: false,
      reason: 'Durable Position count (1) does not match Binance Spot holdings (2). Reconcile holdings before new entries.',
    });
  });
});

function connectedAccount(overrides: Partial<Extract<AccountObservationState, { status: 'connected' }>> = {}) {
  return {
    status: 'connected' as const,
    environment: 'binance-mainnet' as const,
    observedAt: '2026-08-10T08:00:00.000Z',
    spotUsdt: 25,
    spotAvailableUsdt: 25,
    fundingUsdt: 0,
    totalUsdt: 25,
    nonUsdtSpotAssetCount: 0,
    safeguards: {
      ipRestricted: true,
      readingEnabled: true,
      spotTradingEnabled: true,
      withdrawalsEnabled: false,
      transfersEnabled: false,
    },
    error: null,
    ...overrides,
  };
}
