import type { CandleInterval, CandleResponse, MarketWatchResponse, TradingConfiguration, TradingSnapshot } from '../types';

export const tradingApi = {
  session: () => request<TradingSnapshot>('/api/trading/session'),
  configure: (configuration: Partial<TradingConfiguration>) =>
    request<TradingSnapshot>('/api/trading/session', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(configuration),
    }),
  control: (action: 'start' | 'pause') =>
    request<TradingSnapshot>('/api/trading/control', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    }),
  watch: (symbols: string[] | null, lookbackMinutes: number) => {
    const search = new URLSearchParams({ lookback: String(lookbackMinutes) });
    if (symbols?.length) search.set('symbols', symbols.join(','));
    return request<MarketWatchResponse>(`/api/market/watch?${search}`);
  },
  candles: (symbol: string, interval: CandleInterval) =>
    request<CandleResponse>(`/api/market/candles?symbol=${symbol}&interval=${interval}&limit=180`),
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const payload = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? `Request failed (${response.status}).`);
  return payload;
}
