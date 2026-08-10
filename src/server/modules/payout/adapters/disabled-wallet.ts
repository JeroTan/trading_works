import type { WalletTransferPreview } from '../domain/payout';
import type { WalletPort } from '../ports/wallet';

export class DisabledWalletAdapter implements WalletPort {
  async transfer(_command: WalletTransferPreview): Promise<never> {
    throw new Error('Wallet transfers are disabled in MVP.');
  }
}
