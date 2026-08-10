import { BinanceMarketDataAdapter } from '@/server/modules/trading/adapters/binance-market-data';
import { BinanceMainnetAccountAdapter } from '@/server/modules/trading/adapters/binance-mainnet-account';
import { BinanceTestnetExecutionAdapter } from '@/server/modules/trading/adapters/binance-testnet-execution';
import { MainnetReadOnlyExecutionAdapter } from '@/server/modules/trading/adapters/mainnet-readonly-execution';
import { NodeScheduler } from '@/server/modules/trading/adapters/node-scheduler';
import { PaperExecutionAdapter } from '@/server/modules/trading/adapters/paper-execution';
import { createAccountObservationService, type AccountObservationService } from '@/server/modules/trading/application/account-observation-service';
import { createTradingEngine, type TradingEngine } from '@/server/modules/trading/application/trading-engine';
import type { MarketDataPort } from '@/server/modules/trading/ports/market-data';

import { readRuntimeEnvironment } from './runtime-environment';

export interface TradingRuntime {
  engine: TradingEngine;
  marketData: MarketDataPort;
  accountObservation: AccountObservationService | null;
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
      : executionMode === 'mainnet-readonly'
        ? new MainnetReadOnlyExecutionAdapter()
        : new PaperExecutionAdapter();
  const accountObservation = executionMode === 'mainnet-readonly'
    ? createAccountObservationService(
        apiKey && apiSecret ? new BinanceMainnetAccountAdapter({ apiKey, apiSecret }) : null,
      )
    : null;
  const engine = createTradingEngine({
    marketData,
    execution,
    executionMode,
    initialBalance: executionMode === 'mainnet-readonly' ? 0 : undefined,
    scheduler: new NodeScheduler(),
    cycleIntervalMs: 60_000,
  });
  return { engine, marketData, accountObservation };
}
