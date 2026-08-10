import type { PayoutInstruction } from '../domain/payout';
import type { PayoutTranslator } from '../ports/payout-translator';
import { translateWalletPayout } from './payout-translator-helpers';

export class BinancePayoutTranslator implements PayoutTranslator {
  readonly destination = 'binance' as const;
  translate(instruction: PayoutInstruction) {
    return translateWalletPayout(instruction, this.destination, 'crypto-wallet');
  }
}
