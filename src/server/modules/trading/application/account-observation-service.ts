import type { AccountObservation, AccountObservationPort } from '../ports/account-observation';

export type AccountObservationState =
  | (AccountObservation & { status: 'connected'; error: null })
  | {
      status: 'unavailable';
      environment: 'binance-mainnet';
      observedAt: null;
      spotUsdt: null;
      spotAvailableUsdt: null;
      fundingUsdt: null;
      totalUsdt: null;
      nonUsdtSpotAssetCount: null;
      safeguards: null;
      error: string;
    };

export interface AccountObservationService {
  observe(): Promise<AccountObservationState>;
}

export function createAccountObservationService(
  reader: AccountObservationPort | null,
  unavailableReason = 'Binance mainnet credentials are not configured.',
): AccountObservationService {
  return {
    async observe() {
      if (!reader) return unavailable(unavailableReason);
      try {
        return { status: 'connected', ...await reader.observe(), error: null };
      } catch (error) {
        return unavailable(error instanceof Error ? error.message : 'Binance mainnet account is unavailable.');
      }
    },
  };
}

function unavailable(error: string): AccountObservationState {
  return {
    status: 'unavailable',
    environment: 'binance-mainnet',
    observedAt: null,
    spotUsdt: null,
    spotAvailableUsdt: null,
    fundingUsdt: null,
    totalUsdt: null,
    nonUsdtSpotAssetCount: null,
    safeguards: null,
    error,
  };
}
