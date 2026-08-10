import type { PayoutInstruction } from '../domain/payout';
import type { PayoutTranslator } from '../ports/payout-translator';
import { translateWalletPayout } from './payout-translator-helpers';

export class GCashPayoutTranslator implements PayoutTranslator {
  readonly destination = 'gcash' as const;
  translate(instruction: PayoutInstruction) {
    return translateWalletPayout(instruction, this.destination, 'e-wallet');
  }
}
