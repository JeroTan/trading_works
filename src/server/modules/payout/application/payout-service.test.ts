import { describe, expect, it } from 'vitest';

import { createPayoutService } from './payout-service';
import { DisabledWalletAdapter } from '../adapters/disabled-wallet';
import { InMemoryWalletAdapter } from '../adapters/in-memory-wallet';
import { MayaPayoutTranslator } from '../adapters/maya-payout-translator';

describe('PayoutService', () => {
  it('translates canonical realized profit into a Maya wallet transfer preview', () => {
    const service = createPayoutService({ translators: [new MayaPayoutTranslator()] });

    expect(
      service.preview({
        destination: 'maya',
        amount: { value: 1_250.5, currency: 'PHP' },
        recipientReference: '639171234567',
      }),
    ).toEqual({
      provider: 'maya',
      rail: 'e-wallet',
      amountMinor: 125_050,
      currency: 'PHP',
      recipient: '639171234567',
      memo: 'Trading Works realized profit',
    });
  });

  it('keeps application logic isolated from wallet-specific commands', async () => {
    const wallet = new InMemoryWalletAdapter();
    const service = createPayoutService({ translators: [new MayaPayoutTranslator()], wallet });

    const receipt = await service.transfer({
      destination: 'maya',
      amount: { value: 250, currency: 'PHP' },
      recipientReference: '639171234567',
    });

    expect(receipt).toMatchObject({ id: 'memory-1', status: 'accepted' });
    expect(wallet.transfers).toEqual([
      expect.objectContaining({ provider: 'maya', amountMinor: 25_000, recipient: '639171234567' }),
    ]);
  });

  it('rejects a real transfer while MVP wallet execution is disabled', async () => {
    const service = createPayoutService({
      translators: [new MayaPayoutTranslator()],
      wallet: new DisabledWalletAdapter(),
    });

    await expect(
      service.transfer({
        destination: 'maya',
        amount: { value: 250, currency: 'PHP' },
        recipientReference: '639171234567',
      }),
    ).rejects.toThrow('Wallet transfers are disabled in MVP.');
  });
});
