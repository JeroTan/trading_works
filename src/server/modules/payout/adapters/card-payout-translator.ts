import type { PayoutInstruction } from '../domain/payout';
import type { PayoutTranslator } from '../ports/payout-translator';
import { translateWalletPayout } from './payout-translator-helpers';

export class CardPayoutTranslator implements PayoutTranslator {
  readonly destination = 'card' as const;
  translate(instruction: PayoutInstruction) {
    return translateWalletPayout(instruction, this.destination, 'card-payout');
  }
}
