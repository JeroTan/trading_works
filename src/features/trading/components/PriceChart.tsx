import {
  CandlestickSeries,
  ColorType,
  createChart,
  type CandlestickData,
  type IChartApi,
  type ISeriesApi,
  type Time,
} from 'lightweight-charts';
import { BarChart3 } from 'lucide-react';
import { useEffect, useRef } from 'react';

import type { Candle, CandleInterval, MarketQuote } from '../types';

const intervals: CandleInterval[] = ['1m', '5m', '15m', '1h'];

interface PriceChartProps {
  symbol: string;
  interval: CandleInterval;
  candles: Candle[];
  quote?: MarketQuote;
  onInterval: (interval: CandleInterval) => void;
}

export function PriceChart({ symbol, interval, candles, quote, onInterval }: PriceChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const chart = createChart(containerRef.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: '#94a3b8',
        fontFamily: 'Inter, Segoe UI, sans-serif',
      },
      grid: {
        vertLines: { color: 'rgba(51, 65, 85, 0.22)' },
        horzLines: { color: 'rgba(51, 65, 85, 0.22)' },
      },
      rightPriceScale: { borderColor: '#334155' },
      timeScale: { borderColor: '#334155', timeVisible: true, secondsVisible: false },
      crosshair: {
        vertLine: { color: '#94a3b8', labelBackgroundColor: '#334155' },
        horzLine: { color: '#94a3b8', labelBackgroundColor: '#334155' },
      },
    });
    const series = chart.addSeries(CandlestickSeries, {
      upColor: '#22c55e',
      downColor: '#ef4444',
      borderUpColor: '#22c55e',
      borderDownColor: '#ef4444',
      wickUpColor: '#22c55e',
      wickDownColor: '#ef4444',
      priceLineColor: '#22c55e',
    });
    chartRef.current = chart;
    seriesRef.current = series;
    return () => {
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, []);

  useEffect(() => {
    const data: CandlestickData<Time>[] = candles.map((candle) => ({
      time: candle.time as Time,
      open: candle.open,
      high: candle.high,
      low: candle.low,
      close: candle.close,
    }));
    seriesRef.current?.setData(data);
    chartRef.current?.timeScale().fitContent();
  }, [candles, symbol, interval]);

  const first = candles[0];
  const last = candles.at(-1);
  const periodChange = first && last ? ((last.close - first.open) / first.open) * 100 : null;

  return (
    <section className="panel min-w-0 overflow-hidden" aria-labelledby="chart-heading">
      <header className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-lg bg-surface-soft text-brand" aria-hidden="true">
            <BarChart3 className="size-4.5" strokeWidth={1.8} />
          </span>
          <div>
            <h2 id="chart-heading" className="text-sm font-semibold">{symbolLabel(symbol)}</h2>
            <p className="mt-0.5 font-mono text-xs numbers text-ink-muted">
              {quote ? `${formatPrice(quote.price)} · Recent move ${signedPercent(quote.momentumPercent)}` : 'Loading price…'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-app-bg p-1" aria-label="Chart interval">
          {intervals.map((item) => (
            <button
              type="button"
              key={item}
              onClick={() => onInterval(item)}
              aria-pressed={interval === item}
              className={`min-h-9 min-w-10 rounded-md px-2 text-xs font-semibold transition-colors duration-200 ${interval === item ? 'bg-surface-soft text-ink' : 'text-ink-faint hover:text-ink'}`}
            >
              {item}
            </button>
          ))}
        </div>
      </header>
      <div className="relative h-[320px] w-full sm:h-[390px]">
        <div
          ref={containerRef}
          className={`absolute inset-0 ${candles.length ? '' : 'invisible'}`}
          role="img"
          aria-label={`${symbol} candlestick chart. ${candles.length} candles. Period change ${periodChange?.toFixed(2) ?? 'unknown'} percent.`}
        />
        {!candles.length && (
          <div className="grid h-full place-items-center px-6 text-center">
            <div>
              <div className="mx-auto h-28 w-64 animate-pulse rounded-xl bg-surface-soft motion-reduce:animate-none" />
              <p className="mt-4 text-sm text-ink-muted">Loading price chart from Binance…</p>
            </div>
          </div>
        )}
      </div>
      {candles.length > 0 && (
        <details className="border-t border-line px-4 py-3 text-sm">
          <summary className="min-h-11 text-xs font-semibold text-ink-muted hover:text-ink">Price list for screen readers</summary>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[32rem] border-collapse text-left text-xs numbers">
              <caption className="sr-only">Most recent {symbol} candlesticks</caption>
              <thead className="text-ink-faint"><tr><th className="py-2">Time</th><th>Open</th><th>High</th><th>Low</th><th>Close</th></tr></thead>
              <tbody className="text-ink-muted">
                {candles.slice(-8).reverse().map((candle) => (
                  <tr key={candle.time} className="border-t border-line"><td className="py-2">{new Date(candle.time * 1000).toLocaleString()}</td><td>{formatPrice(candle.open)}</td><td>{formatPrice(candle.high)}</td><td>{formatPrice(candle.low)}</td><td>{formatPrice(candle.close)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}

const symbolLabel = (symbol: string) => symbol.endsWith('USDT') ? `${symbol.slice(0, -4)} / USDT` : symbol;
const signedPercent = (value: number) => `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
const formatPrice = (value: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: value < 1 ? 6 : 2 }).format(value);
