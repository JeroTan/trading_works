import type { PayoutInstruction, WalletTransferPreview } from '../domain/payout';
import type { PayoutTranslator } from '../ports/payout-translator';
import type { PayoutReceipt, WalletPort } from '../ports/wallet';

interface PayoutServiceDependencies {
  translators: PayoutTranslator[];
  wallet?: WalletPort;
}

export interface PayoutService {
  preview(instruction: PayoutInstruction): WalletTransferPreview;
  transfer(instruction: PayoutInstruction): Promise<PayoutReceipt>;
}

export function createPayoutService({ translators, wallet }: PayoutServiceDependencies): PayoutService {
  const translatorsByDestination = new Map(translators.map((translator) => [translator.destination, translator]));
  return {
    preview(instruction) {
      validateInstruction(instruction);
      const translator = translatorsByDestination.get(instruction.destination);
      if (!translator) throw new Error(`Payout destination ${instruction.destination} is not supported.`);
      return translator.translate(instruction);
    },
    async transfer(instruction) {
      if (!wallet) throw new Error('No wallet adapter is configured.');
      return wallet.transfer(this.preview(instruction));
    },
  };
}

function validateInstruction(instruction: PayoutInstruction) {
  if (!Number.isFinite(instruction.amount.value) || instruction.amount.value <= 0) {
    throw new Error('Payout amount must be greater than zero.');
  }
  if (!instruction.recipientReference.trim()) throw new Error('Payout recipient is required.');
}
