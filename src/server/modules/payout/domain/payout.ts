import type { PayoutDestination } from '../../../shared/domain/payout-destination';

export type { PayoutDestination } from '../../../shared/domain/payout-destination';
export type PayoutCurrency = 'PHP' | 'USDT';

export interface PayoutInstruction {
  destination: PayoutDestination;
  amount: { value: number; currency: PayoutCurrency };
  recipientReference: string;
}

export interface WalletTransferPreview {
  provider: PayoutDestination;
  rail: 'crypto-wallet' | 'e-wallet' | 'card-payout';
  amountMinor: number;
  currency: PayoutCurrency;
  recipient: string;
  memo: string;
}
