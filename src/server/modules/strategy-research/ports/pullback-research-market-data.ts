import type { PullbackResearchCandle } from '../domain/pullback-research';

export interface PullbackResearchMarketScanRequest {
  universe: 'auto' | string[];
  lookbackMinutes: number;
}

export interface PullbackResearchMarketQuote {
  symbol: string;
  price: number;
  momentumPercent: number;
  change24hPercent: number;
  quoteVolume: number;
  observedAt: string;
}

export interface PullbackResearchMarketDataPort {
  scanMarkets(request: PullbackResearchMarketScanRequest): Promise<PullbackResearchMarketQuote[]>;
  getCandles(symbol: string, interval: '15m' | '1h', limit: number): Promise<PullbackResearchCandle[]>;
}
