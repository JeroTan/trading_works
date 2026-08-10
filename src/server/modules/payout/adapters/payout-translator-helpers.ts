import type { PayoutCurrency, PayoutDestination, PayoutInstruction, WalletTransferPreview } from '../domain/payout';

export function translateWalletPayout(
  instruction: PayoutInstruction,
  provider: PayoutDestination,
  rail: WalletTransferPreview['rail'],
): WalletTransferPreview {
  return {
    provider,
    rail,
    amountMinor: toMinorUnits(instruction.amount.value, instruction.amount.currency),
    currency: instruction.amount.currency,
    recipient: instruction.recipientReference.trim(),
    memo: 'Trading Works realized profit',
  };
}

function toMinorUnits(value: number, currency: PayoutCurrency) {
  const scale = currency === 'USDT' ? 1_000_000 : 100;
  return Math.round(value * scale);
}
