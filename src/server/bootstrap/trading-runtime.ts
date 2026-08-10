import { BinanceMarketDataAdapter } from '@/server/modules/trading/adapters/binance-market-data';
import { BinanceMainnetAccountAdapter } from '@/server/modules/trading/adapters/binance-mainnet-account';
import { BinanceMainnetExecutionAdapter } from '@/server/modules/trading/adapters/binance-mainnet-execution';
import { BinanceTestnetExecutionAdapter } from '@/server/modules/trading/adapters/binance-testnet-execution';
import { MainnetReadOnlyExecutionAdapter } from '@/server/modules/trading/adapters/mainnet-readonly-execution';
import { NodeScheduler } from '@/server/modules/trading/adapters/node-scheduler';
import { PaperExecutionAdapter } from '@/server/modules/trading/adapters/paper-execution';
import { SqliteTradingRepository } from '@/server/modules/trading/adapters/sqlite-trading-repository';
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
  const { executionMode, apiKey, apiSecret, liveMaxOrderUsdt } = readRuntimeEnvironment().trading;
  const repository = new SqliteTradingRepository();
  const execution =
    executionMode === 'testnet'
      ? new BinanceTestnetExecutionAdapter({
          apiKey,
          apiSecret,
          intentRepository: repository,
          intentScope: executionMode,
        })
      : executionMode === 'mainnet-readonly'
        ? new MainnetReadOnlyExecutionAdapter()
        : executionMode === 'mainnet-live'
          ? new BinanceMainnetExecutionAdapter({
              apiKey,
              apiSecret,
              maxBuyQuoteAmount: liveMaxOrderUsdt,
              intentRepository: repository,
              intentScope: executionMode,
            })
          : new PaperExecutionAdapter();
  const accountObservation = executionMode === 'mainnet-readonly' || executionMode === 'mainnet-live'
    ? createAccountObservationService(
        apiKey && apiSecret ? new BinanceMainnetAccountAdapter({ apiKey, apiSecret }) : null,
      )
    : null;
  const engine = createTradingEngine({
    marketData,
    execution,
    executionMode,
    initialBalance: executionMode === 'mainnet-readonly' || executionMode === 'mainnet-live' ? 0 : undefined,
    riskCeilings: executionMode === 'mainnet-live'
      ? { orderSize: liveMaxOrderUsdt, maxOpenPositions: 1, lossLimitPercent: 5 }
      : undefined,
    scheduler: new NodeScheduler(),
    stateRepository: repository,
  });
  return { engine, marketData, accountObservation };
}
