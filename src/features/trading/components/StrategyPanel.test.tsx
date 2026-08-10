// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { TradingConfiguration } from '../types';
import { StrategyPanel } from './StrategyPanel';

afterEach(cleanup);

describe('StrategyPanel', () => {
  it('disables Watchlist selection while Auto Universe owns market selection', () => {
    const onUpdate = vi.fn(async () => undefined);
    render(<StrategyPanel configuration={configuration()} pending={false} onUpdate={onUpdate} />);

    expect((screen.getByRole('checkbox', { name: /Coins to scan/i }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText('Automatically scan all eligible markets')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'BTC' }).matches(':disabled')).toBe(true);

    fireEvent.click(screen.getByRole('checkbox', { name: /Coins to scan/i }));
    expect(onUpdate).toHaveBeenCalledWith({ autoUniverse: false });
  });

  it('keeps at least one Watchlist market and can add another', () => {
    const onUpdate = vi.fn(async () => undefined);
    render(
      <StrategyPanel
        configuration={configuration({ autoUniverse: false, watchlist: ['BTCUSDT'] })}
        pending={false}
        onUpdate={onUpdate}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'BTC' }));
    expect(onUpdate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'ETH' }));
    expect(onUpdate).toHaveBeenCalledWith({ watchlist: ['BTCUSDT', 'ETHUSDT'] });
  });

  it('updates Payout Destination without moving money', () => {
    const onUpdate = vi.fn(async () => undefined);
    render(<StrategyPanel configuration={configuration()} pending={false} onUpdate={onUpdate} />);

    fireEvent.change(screen.getByRole('combobox', { name: /Payout destination/i }), {
      target: { value: 'gcash' },
    });

    expect(onUpdate).toHaveBeenCalledWith({ payoutDestination: 'gcash' });
    expect(screen.getByText(/real transfers stay disabled/i)).toBeTruthy();
  });

  it('commits valid strategy details and restores out-of-range input', () => {
    const onUpdate = vi.fn(async () => undefined);
    render(<StrategyPanel configuration={configuration()} pending={false} onUpdate={onUpdate} />);
    fireEvent.click(screen.getByText('Strategy details'));
    const input = screen.getByRole('spinbutton', { name: /Move trigger/i }) as HTMLInputElement;

    fireEvent.change(input, { target: { value: '0' } });
    fireEvent.blur(input);
    expect(onUpdate).not.toHaveBeenCalled();
    expect(input.value).toBe('3');

    fireEvent.change(input, { target: { value: '4.5' } });
    fireEvent.blur(input);
    expect(onUpdate).toHaveBeenCalledWith({ momentumTriggerPercent: 4.5 });
  });
});

function configuration(overrides: Partial<TradingConfiguration> = {}): TradingConfiguration {
  return {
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
    ...overrides,
  };
}
