import type { PayoutDestination, PayoutInstruction, WalletTransferPreview } from '../domain/payout';

export interface PayoutTranslator {
  readonly destination: PayoutDestination;
  translate(instruction: PayoutInstruction): WalletTransferPreview;
}
