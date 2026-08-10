import type { AccountObservationState } from './account-observation-service';

interface MainnetLiveStartInput {
  account: AccountObservationState;
  entryOrderSize: number;
  freshProcess: boolean;
  trackedPositionCount: number;
}

export type MainnetLiveStartAssessment =
  | { ok: true; cashBalance: number }
  | { ok: false; reason: string };

export function assessMainnetLiveStart(input: MainnetLiveStartInput): MainnetLiveStartAssessment {
  if (input.account.status === 'unavailable') return { ok: false, reason: input.account.error };
  const safeguards = input.account.safeguards;
  if (!safeguards.ipRestricted) {
    return { ok: false, reason: 'Enable Binance trusted-IP restriction before live trading.' };
  }
  if (!safeguards.readingEnabled) {
    return { ok: false, reason: 'Enable Binance API reading before live trading.' };
  }
  if (!safeguards.spotTradingEnabled) {
    return { ok: false, reason: 'Enable Binance Spot trading permission before live trading.' };
  }
  if (safeguards.withdrawalsEnabled || safeguards.transfersEnabled) {
    return { ok: false, reason: 'Disable Binance withdrawals and transfers before live trading.' };
  }
  if (input.freshProcess && input.trackedPositionCount === 0 && input.account.nonUsdtSpotAssetCount > 0) {
    const count = input.account.nonUsdtSpotAssetCount;
    return {
      ok: false,
      reason: `Fresh live runtime found ${count} non-USDT Spot asset${count === 1 ? '' : 's'}. Use a dedicated empty Spot wallet or reconcile holdings first.`,
    };
  }
  if (!input.freshProcess && input.account.nonUsdtSpotAssetCount !== input.trackedPositionCount) {
    return {
      ok: false,
      reason: `Durable Position count (${input.trackedPositionCount}) does not match Binance Spot holdings (${input.account.nonUsdtSpotAssetCount}). Reconcile holdings before new entries.`,
    };
  }
  if (!(input.entryOrderSize > 0)) {
    return { ok: false, reason: 'Planned live Order Amount must be greater than zero.' };
  }
  if (input.account.spotAvailableUsdt < input.entryOrderSize) {
    return {
      ok: false,
      reason: `Live trading needs at least ${input.entryOrderSize.toFixed(2)} free Spot USDT; available: ${input.account.spotAvailableUsdt.toFixed(8)} USDT.`,
    };
  }
  return { ok: true, cashBalance: input.account.spotAvailableUsdt };
}
