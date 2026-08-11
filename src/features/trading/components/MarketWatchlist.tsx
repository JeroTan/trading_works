import { ArrowDownRight, ArrowUpRight, Radio } from 'lucide-react';

import type { MarketQuote } from '../types';

interface MarketWatchlistProps {
  quotes: MarketQuote[];
  selectedSymbol: string;
  lookbackMinutes: number;
  onSelect: (symbol: string) => void;
}

export function MarketWatchlist({ quotes, selectedSymbol, lookbackMinutes, onSelect }: MarketWatchlistProps) {
  return (
    <aside className="panel min-w-0 overflow-hidden" aria-labelledby="watchlist-heading">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div>
          <h2 id="watchlist-heading" className="text-sm font-semibold">Coins being watched</h2>
          <p className="mt-0.5 text-xs text-ink-faint">Price move over {lookbackMinutes} min</p>
        </div>
        <Radio aria-label="Live market data" className="size-4 text-positive" strokeWidth={1.8} />
      </div>
      <div className="flex gap-2 overflow-x-auto p-2 xl:block xl:max-h-[calc(100dvh-15rem)] xl:overflow-y-auto">
        {quotes.length ? (
          quotes.slice(0, 12).map((quote) => {
            const positive = quote.momentumPercent >= 0;
            const active = quote.symbol === selectedSymbol;
            return (
              <button
                type="button"
                key={quote.symbol}
                onClick={() => onSelect(quote.symbol)}
                aria-pressed={active}
                className={`min-w-44 rounded-xl border p-3 text-left transition-colors duration-200 xl:mb-1 xl:w-full xl:min-w-0 ${
                  active ? 'border-brand bg-brand/8' : 'border-transparent hover:border-line hover:bg-surface-soft'
                }`}
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold">{symbolLabel(quote.symbol)}</span>
                  <span className={`flex items-center gap-0.5 font-mono text-xs ${positive ? 'text-positive' : 'text-negative'}`}>
                    {positive ? <ArrowUpRight aria-hidden="true" className="size-3.5" /> : <ArrowDownRight aria-hidden="true" className="size-3.5" />}
                    {positive ? '+' : ''}{quote.momentumPercent.toFixed(2)}%
                  </span>
                </span>
                <span className="mt-2 block font-mono text-sm numbers text-ink-muted">{formatPrice(quote.price)}</span>
                <span className="mt-1 block text-[0.68rem] text-ink-faint">24h {signedPercent(quote.change24hPercent)}</span>
              </button>
            );
          })
        ) : (
          <div className="min-w-64 p-4 xl:min-w-0">
            <div className="h-4 w-24 animate-pulse rounded bg-surface-soft motion-reduce:animate-none" />
            <p className="mt-3 text-sm leading-6 text-ink-muted">Loading coin prices from Binance…</p>
          </div>
        )}
      </div>
    </aside>
  );
}

const symbolLabel = (symbol: string) => symbol.endsWith('USDT') ? `${symbol.slice(0, -4)} / USDT` : symbol;
const signedPercent = (value: number) => `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
const formatPrice = (value: number) =>
  new Intl.NumberFormat('en-US', { minimumFractionDigits: value < 1 ? 4 : 2, maximumFractionDigits: value < 1 ? 6 : 2 }).format(value);
