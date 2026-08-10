import type { PayoutInstruction } from '../domain/payout';
import type { PayoutTranslator } from '../ports/payout-translator';
import { translateWalletPayout } from './payout-translator-helpers';

export class MayaPayoutTranslator implements PayoutTranslator {
  readonly destination = 'maya' as const;
  translate(instruction: PayoutInstruction) {
    return translateWalletPayout(instruction, this.destination, 'e-wallet');
  }
}
