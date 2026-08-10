import { BinanceMarketDataAdapter } from '@/server/modules/trading/adapters/binance-market-data';
import { BinanceTestnetExecutionAdapter } from '@/server/modules/trading/adapters/binance-testnet-execution';
import { NodeScheduler } from '@/server/modules/trading/adapters/node-scheduler';
import { PaperExecutionAdapter } from '@/server/modules/trading/adapters/paper-execution';
import { createTradingEngine, type TradingEngine } from '@/server/modules/trading/application/trading-engine';
import type { MarketDataPort } from '@/server/modules/trading/ports/market-data';

import { readRuntimeEnvironment } from './runtime-environment';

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
  const { executionMode, apiKey, apiSecret } = readRuntimeEnvironment().trading;
  const execution =
    executionMode === 'testnet'
      ? new BinanceTestnetExecutionAdapter({
          apiKey,
          apiSecret,
        })
      : new PaperExecutionAdapter();
  const engine = createTradingEngine({
    marketData,
    execution,
    executionMode,
    scheduler: new NodeScheduler(),
    cycleIntervalMs: 60_000,
  });
  return { engine, marketData };
}
