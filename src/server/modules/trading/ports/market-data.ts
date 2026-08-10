import type { Candle, CandleInterval, MarketQuote } from '../domain/market';

export type { Candle, CandleInterval, MarketQuote } from '../domain/market';

export interface MarketScanRequest {
  universe: 'auto' | string[];
  lookbackMinutes: number;
  includeSymbols?: string[];
}

export interface MarketDataPort {
  scanMarkets(request: MarketScanRequest): Promise<MarketQuote[]>;
  getCandles(symbol: string, interval: CandleInterval, limit: number): Promise<Candle[]>;
}
