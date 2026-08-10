import { describe, expect, it } from 'vitest';

import { createPayoutService } from './payout-service';
import { DisabledWalletAdapter } from '../adapters/disabled-wallet';
import { InMemoryWalletAdapter } from '../adapters/in-memory-wallet';
import { BinancePayoutTranslator } from '../adapters/binance-payout-translator';
import { CardPayoutTranslator } from '../adapters/card-payout-translator';
import { GCashPayoutTranslator } from '../adapters/gcash-payout-translator';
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

  it.each([
    [new BinancePayoutTranslator(), 'binance', 'crypto-wallet'],
    [new MayaPayoutTranslator(), 'maya', 'e-wallet'],
    [new GCashPayoutTranslator(), 'gcash', 'e-wallet'],
    [new CardPayoutTranslator(), 'card', 'card-payout'],
  ] as const)('translates %s through its provider boundary', (translator, destination, rail) => {
    const service = createPayoutService({ translators: [translator] });

    expect(
      service.preview({
        destination,
        amount: { value: 1.25, currency: 'PHP' },
        recipientReference: ' recipient-1 ',
      }),
    ).toMatchObject({ provider: destination, rail, amountMinor: 125, recipient: 'recipient-1' });
  });

  it('uses six decimal minor units for USDT payout previews', () => {
    const service = createPayoutService({ translators: [new BinancePayoutTranslator()] });

    expect(
      service.preview({
        destination: 'binance',
        amount: { value: 1.234567, currency: 'USDT' },
        recipientReference: 'spot-wallet',
      }).amountMinor,
    ).toBe(1_234_567);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('rejects invalid payout amount %s', (value) => {
    const service = createPayoutService({ translators: [new MayaPayoutTranslator()] });

    expect(() =>
      service.preview({
        destination: 'maya',
        amount: { value, currency: 'PHP' },
        recipientReference: '639171234567',
      }),
    ).toThrow('Payout amount must be greater than zero.');
  });

  it('rejects missing recipient, unsupported destination, and missing wallet adapter', async () => {
    const service = createPayoutService({ translators: [new MayaPayoutTranslator()] });
    const instruction = {
      destination: 'maya' as const,
      amount: { value: 100, currency: 'PHP' as const },
      recipientReference: '639171234567',
    };

    expect(() => service.preview({ ...instruction, recipientReference: ' ' })).toThrow('Payout recipient is required.');
    expect(() => service.preview({ ...instruction, destination: 'gcash' })).toThrow(
      'Payout destination gcash is not supported.',
    );
    await expect(service.transfer(instruction)).rejects.toThrow('No wallet adapter is configured.');
  });
});
