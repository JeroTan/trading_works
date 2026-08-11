import { BinanceMarketDataAdapter } from '@/server/modules/trading/adapters/binance-market-data';

import type {
  PullbackResearchMarketDataPort,
  PullbackResearchMarketScanRequest,
} from '../ports/pullback-research-market-data';

export class BinancePullbackResearchMarketDataAdapter implements PullbackResearchMarketDataPort {
  private readonly delegate = new BinanceMarketDataAdapter({ maxAutoMarkets: 20 });

  scanMarkets(request: PullbackResearchMarketScanRequest) {
    return this.delegate.scanMarkets(request);
  }

  getCandles(symbol: string, interval: '15m' | '1h', limit: number) {
    return this.delegate.getCandles(symbol, interval, limit);
  }
}
