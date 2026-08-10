import type { WalletTransferPreview } from '../domain/payout';
import type { PayoutReceipt, WalletPort } from '../ports/wallet';

export class InMemoryWalletAdapter implements WalletPort {
  readonly transfers: WalletTransferPreview[] = [];

  async transfer(command: WalletTransferPreview): Promise<PayoutReceipt> {
    this.transfers.push(command);
    return { id: `memory-${this.transfers.length}`, status: 'accepted', acceptedAt: new Date(0).toISOString() };
  }
}
