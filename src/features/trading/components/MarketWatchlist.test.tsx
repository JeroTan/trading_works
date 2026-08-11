// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MarketWatchlist } from './MarketWatchlist';

afterEach(cleanup);

describe('MarketWatchlist', () => {
  it('shows observed movement and lets Operator select chart market', () => {
    const onSelect = vi.fn();
    render(
      <MarketWatchlist
        quotes={[
          quote('BTCUSDT', 64_000, 2.5),
          quote('ETHUSDT', 3_200, -1.25),
        ]}
        selectedSymbol="BTCUSDT"
        lookbackMinutes={2}
        onSelect={onSelect}
      />,
    );

    expect(screen.getByText('Price move over 2 min')).toBeTruthy();
    expect(screen.getByRole('button', { name: /BTC \/ USDT/i }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('+2.50%')).toBeTruthy();
    expect(screen.getByText('-1.25%')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /ETH \/ USDT/i }));
    expect(onSelect).toHaveBeenCalledWith('ETHUSDT');
  });

  it('keeps a clear loading state before Binance observations arrive', () => {
    render(<MarketWatchlist quotes={[]} selectedSymbol="BTCUSDT" lookbackMinutes={5} onSelect={vi.fn()} />);

    expect(screen.getByText(/Loading coin prices from Binance/i)).toBeTruthy();
  });
});

const quote = (symbol: string, price: number, momentumPercent: number) => ({
  symbol,
  price,
  momentumPercent,
  change24hPercent: momentumPercent,
  quoteVolume: 1_000_000,
  observedAt: '2026-08-10T07:00:00.000Z',
});
