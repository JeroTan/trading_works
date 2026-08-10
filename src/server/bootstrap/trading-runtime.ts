import { BinanceMarketDataAdapter } from '@/server/modules/trading/adapters/binance-market-data';
import { BinanceTestnetExecutionAdapter } from '@/server/modules/trading/adapters/binance-testnet-execution';
import { NodeScheduler } from '@/server/modules/trading/adapters/node-scheduler';
import { PaperExecutionAdapter } from '@/server/modules/trading/adapters/paper-execution';
import { createTradingEngine, type TradingEngine } from '@/server/modules/trading/application/trading-engine';
import type { MarketDataPort } from '@/server/modules/trading/ports/market-data';

export interface TradingRuntime {
  engine: TradingEngine;
  marketData: MarketDataPort;
}

const runtimeGlobal = globalThis as typeof globalThis & {
  __tradingWorksRuntime?: TradingRuntime;
};

export function getTradingRuntime() {
  runtimeGlobal.__tradingWorksRuntime ??= createTradingRuntime();
  return runtimeGlobal.__tradingWorksRuntime;
}

function createTradingRuntime(): TradingRuntime {
  const marketData = new BinanceMarketDataAdapter();
  const configuredMode = process.env.BINANCE_EXECUTION_MODE === 'testnet' ? 'testnet' : 'paper';
  const execution =
    configuredMode === 'testnet'
      ? new BinanceTestnetExecutionAdapter({
          apiKey: process.env.BINANCE_API_KEY ?? '',
          apiSecret: process.env.BINANCE_API_SECRET ?? '',
        })
      : new PaperExecutionAdapter();
  const engine = createTradingEngine({
    marketData,
    execution,
    executionMode: configuredMode,
    scheduler: new NodeScheduler(),
    cycleIntervalMs: 60_000,
  });
  return { engine, marketData };
}
