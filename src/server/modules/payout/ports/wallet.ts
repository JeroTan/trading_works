import type { WalletTransferPreview } from '../domain/payout';

export interface PayoutReceipt {
  id: string;
  status: 'accepted';
  acceptedAt: string;
}

export interface WalletPort {
  transfer(command: WalletTransferPreview): Promise<PayoutReceipt>;
}
