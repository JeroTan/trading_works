export interface AccountSafeguards {
  ipRestricted: boolean;
  readingEnabled: boolean;
  spotTradingEnabled: boolean;
  withdrawalsEnabled: boolean;
  transfersEnabled: boolean;
}

export interface AccountObservation {
  environment: 'binance-mainnet';
  observedAt: string;
  spotUsdt: number;
  spotAvailableUsdt: number;
  fundingUsdt: number;
  totalUsdt: number;
  nonUsdtSpotAssetCount: number;
  safeguards: AccountSafeguards;
}

export interface AccountObservationPort {
  observe(): Promise<AccountObservation>;
}
