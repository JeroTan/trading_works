import type { TradingConfiguration, TradingSnapshot } from '@/server/modules/trading/domain/trading-session';
import type { Candle, CandleInterval, MarketQuote } from '@/server/modules/trading/ports/market-data';

export type { Candle, CandleInterval, MarketQuote, TradingConfiguration, TradingSnapshot };

export interface CandleResponse {
  symbol: string;
  interval: CandleInterval;
  candles: Candle[];
}
