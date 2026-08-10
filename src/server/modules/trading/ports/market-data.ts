export interface MarketScanRequest {
  universe: 'auto' | string[];
  lookbackMinutes: number;
  includeSymbols?: string[];
}

export interface MarketQuote {
  symbol: string;
  price: number;
  momentumPercent: number;
  change24hPercent: number;
  quoteVolume: number;
  observedAt: string;
}

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type CandleInterval = '1m' | '5m' | '15m' | '1h';

export interface MarketDataPort {
  scanMarkets(request: MarketScanRequest): Promise<MarketQuote[]>;
  getCandles(symbol: string, interval: CandleInterval, limit: number): Promise<Candle[]>;
}
