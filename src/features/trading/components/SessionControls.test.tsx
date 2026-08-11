// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { TradingSnapshot } from '../types';
import { SessionControls } from './SessionControls';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('SessionControls', () => {
  it('requires confirmation before starting real-money automation', () => {
    const onControl = vi.fn(async () => undefined);
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderControls({ snapshot: snapshot({ executionMode: 'mainnet-live' }), onControl });

    expect(screen.getByText('REAL MONEY')).toBeTruthy();
    const button = screen.getByRole('button', { name: 'Start using real money' });
    fireEvent.click(button);
    expect(onControl).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(confirmation).toHaveBeenCalledTimes(2);
    expect(onControl).toHaveBeenCalledWith('start');
  });

  it('shows production account as read-only and blocks Trading Session start', () => {
    renderControls({
      snapshot: snapshot({
        executionMode: 'mainnet-readonly',
        account: {
          status: 'connected',
          environment: 'binance-mainnet',
          observedAt: '2026-08-10T08:00:00.000Z',
          spotUsdt: 0,
          spotAvailableUsdt: 0,
          fundingUsdt: 12.3456789,
          totalUsdt: 12.3456789,
          nonUsdtSpotAssetCount: 0,
          safeguards: {
            ipRestricted: true,
            readingEnabled: true,
            spotTradingEnabled: true,
            withdrawalsEnabled: false,
            transfersEnabled: false,
          },
          error: null,
        },
      }),
    });

    expect((screen.getByRole('button', { name: 'Buying and selling locked' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('READ ONLY')).toBeTruthy();
    expect(screen.queryByRole('spinbutton', { name: /Stop after losing/i })).toBeNull();
  });

  it('lets Operator start and pause Trading Session through one control', () => {
    const onControl = vi.fn(async () => undefined);
    const { rerender } = renderControls({ snapshot: snapshot({ status: 'paused' }), onControl });

    fireEvent.click(screen.getByRole('button', { name: 'Start automatic trading' }));
    expect(onControl).toHaveBeenLastCalledWith('start');

    rerender(
      <SessionControls
        snapshot={snapshot({ status: 'running' })}
        pending={false}
        displayCurrency="USDT"
        displayRate={1}
        onControl={onControl}
        onConfiguration={vi.fn(async () => undefined)}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Turn off automatic trading' }));
    expect(onControl).toHaveBeenLastCalledWith('pause');
  });

  it('accepts a 10% stop-after-losing limit and restores values below 1%', () => {
    const onConfiguration = vi.fn(async () => undefined);
    const confirmation = vi.spyOn(window, 'confirm');
    renderControls({ onConfiguration });
    const input = screen.getByRole('spinbutton', { name: /Stop after losing/i }) as HTMLInputElement;

    fireEvent.change(input, { target: { value: '0.5' } });
    fireEvent.blur(input);
    expect(onConfiguration).not.toHaveBeenCalled();
    expect(input.value).toBe('5');

    fireEvent.change(input, { target: { value: '10' } });
    fireEvent.blur(input);
    expect(onConfiguration).toHaveBeenCalledWith({ lossLimitPercent: 10 });
    expect(confirmation).not.toHaveBeenCalled();
  });

  it('warns above 10% but saves when Operator chooses Continue', () => {
    const onConfiguration = vi.fn(async () => undefined);
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderControls({ onConfiguration });
    const input = screen.getByRole('spinbutton', { name: /Stop after losing/i }) as HTMLInputElement;

    fireEvent.change(input, { target: { value: '25' } });
    fireEvent.blur(input);

    expect(confirmation).toHaveBeenCalledWith(expect.stringContaining('fallen about 25%'));
    expect(onConfiguration).toHaveBeenCalledWith({ lossLimitPercent: 25 });
  });

  it('restores saved limit when Operator cancels high-loss warning', () => {
    const onConfiguration = vi.fn(async () => undefined);
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderControls({ onConfiguration });
    const input = screen.getByRole('spinbutton', { name: /Stop after losing/i }) as HTMLInputElement;

    fireEvent.change(input, { target: { value: '50' } });
    fireEvent.blur(input);

    expect(onConfiguration).not.toHaveBeenCalled();
    expect(input.value).toBe('5');
  });

  it('edits Fixed Trade amount in selected display currency and stores USDT', () => {
    const onConfiguration = vi.fn(async () => undefined);
    renderControls({ displayCurrency: 'PHP', displayRate: 60, onConfiguration });
    const input = screen.getByRole('spinbutton', { name: /Money per buy/i }) as HTMLInputElement;

    expect(input.value).toBe('6000.00');
    fireEvent.change(input, { target: { value: '7200' } });
    fireEvent.blur(input);

    expect(onConfiguration).toHaveBeenCalledWith({ orderSize: 120 });
  });

  it('shows Dynamic Trade amount as one third of cash under Fixed ceiling', () => {
    const onConfiguration = vi.fn(async () => undefined);
    renderControls({
      snapshot: snapshot({
        cashBalance: 20.56,
        configuration: { ...snapshot().configuration, positionSizingMode: 'dynamic', orderSize: 10 },
      }),
      displayCurrency: 'PHP',
      displayRate: 60,
      onConfiguration,
    });
    const input = screen.getByRole('spinbutton', { name: /Money per buy/i }) as HTMLInputElement;

    expect(input.value).toBe('411.00');
    expect(input.readOnly).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: 'Same amount' }));
    expect(onConfiguration).toHaveBeenCalledWith({ positionSizingMode: 'fixed' });
  });

  it('blocks a new session while halted Positions remain in close-only retry', () => {
    renderControls({
      snapshot: snapshot({
        status: 'halted',
        haltReason: 'Loss Limit reached (5.00%).',
        positions: [position],
      }),
    });

    const button = screen.getByRole('button', { name: 'Selling held coins…' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByText(/keeps trying to sell coins it still holds/i)).toBeTruthy();
  });

  it('labels a halted live session without implying automation is merely paused', () => {
    renderControls({
      snapshot: snapshot({
        status: 'halted',
        executionMode: 'mainnet-live',
        haltReason: 'Loss Limit reached (5.00%).',
      }),
    });

    expect(screen.getByRole('heading', { name: 'Real-money trading stopped' })).toBeTruthy();
    expect(screen.getByText('Stop-after-losing limit reached (5.00%).')).toBeTruthy();
  });
});

function renderControls(overrides: Partial<Parameters<typeof SessionControls>[0]> = {}) {
  return render(
    <SessionControls
      snapshot={snapshot()}
      pending={false}
      displayCurrency="USDT"
      displayRate={1}
      onControl={vi.fn(async () => undefined)}
      onConfiguration={vi.fn(async () => undefined)}
      {...overrides}
    />,
  );
}

function snapshot(overrides: Partial<TradingSnapshot> = {}): TradingSnapshot {
  return {
    status: 'paused',
    executionMode: 'testnet',
    account: null,
    cashBalance: 1_000,
    equity: 1_000,
    startingEquity: 1_000,
    realizedPnl: 0,
    returnPercent: 0,
    positions: [],
    configuration: {
      lossLimitPercent: 5,
      autoUniverse: true,
      watchlist: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'],
      payoutDestination: 'binance',
      positionSizingMode: 'fixed',
      orderSize: 100,
      momentumTriggerPercent: 3,
      lookbackMinutes: 5,
      recheckInterval: 10,
      stopLossPercent: 3,
      takeProfitPercent: 6,
      trailingStopEnabled: true,
      trailingStopPercent: 0.4,
      trailingTakeProfitStepPercent: 0.1,
      maxOpenPositions: 3,
    },
    latestQuotes: [],
    activity: [],
    startedAt: null,
    lastScanAt: null,
    haltReason: null,
    ...overrides,
  };
}

const position = {
  symbol: 'BTCUSDT',
  entryPrice: 100,
  currentPrice: 94,
  baseQuantity: 1,
  quoteAmount: 100,
  openedAt: '2026-08-10T07:00:00.000Z',
  unrealizedPnl: -6,
  unrealizedPnlPercent: -6,
  stopLossThresholdPercent: -3,
  takeProfitThresholdPercent: 6,
  trailingStopArmed: false,
};
