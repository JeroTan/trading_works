// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const chartSpies = vi.hoisted(() => ({
  setData: vi.fn(),
  fitContent: vi.fn(),
  remove: vi.fn(),
}));

vi.mock('lightweight-charts', () => ({
  CandlestickSeries: {},
  ColorType: { Solid: 'solid' },
  createChart: () => ({
    addSeries: () => ({ setData: chartSpies.setData }),
    timeScale: () => ({ fitContent: chartSpies.fitContent }),
    remove: chartSpies.remove,
  }),
}));

import { PriceChart } from './PriceChart';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('PriceChart', () => {
  it('renders Binance candles accessibly and changes chart interval', () => {
    const onInterval = vi.fn();
    render(
      <PriceChart
        symbol="BTCUSDT"
        interval="1m"
        candles={candles}
        quote={{
          symbol: 'BTCUSDT',
          price: 102,
          momentumPercent: 2,
          change24hPercent: 3,
          quoteVolume: 1_000_000,
          observedAt: '2026-08-10T07:00:00.000Z',
        }}
        onInterval={onInterval}
      />,
    );

    expect(screen.getByRole('img', { name: /2 candles.*2.00 percent/i })).toBeTruthy();
    expect(chartSpies.setData).toHaveBeenCalledWith([
      { time: 1_723_276_800, open: 100, high: 102, low: 99, close: 101 },
      { time: 1_723_276_860, open: 101, high: 103, low: 100, close: 102 },
    ]);

    fireEvent.click(screen.getByRole('button', { name: '5m' }));
    expect(onInterval).toHaveBeenCalledWith('5m');

    fireEvent.click(screen.getByText('Price list for screen readers'));
    expect(screen.getByRole('table')).toBeTruthy();
    expect(screen.getAllByRole('row')).toHaveLength(3);
  });

  it('shows loading state while candle data is unavailable', () => {
    render(<PriceChart symbol="BTCUSDT" interval="1m" candles={[]} onInterval={vi.fn()} />);

    expect(screen.getByText(/Loading price chart from Binance/i)).toBeTruthy();
  });
});

const candles = [
  { time: 1_723_276_800, open: 100, high: 102, low: 99, close: 101, volume: 10 },
  { time: 1_723_276_860, open: 101, high: 103, low: 100, close: 102, volume: 12 },
];
