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
import { BinancePullbackResearchMarketDataAdapter } from '@/server/modules/strategy-research/adapters/binance-pullback-research-market-data';
import { NodePullbackResearchScheduler } from '@/server/modules/strategy-research/adapters/node-pullback-research-scheduler';
import { SqlitePullbackResearchRepository } from '@/server/modules/strategy-research/adapters/sqlite-pullback-research-repository';
import {
  createPullbackResearchService,
  createUnavailablePullbackResearchService,
  type PullbackResearchService,
} from '@/server/modules/strategy-research/application/pullback-research-service';
import { LOSS_LIMIT_MAX_PERCENT } from '@/shared/domain/loss-limit';

import { readRuntimeEnvironment } from './runtime-environment';

export interface TradingRuntime {
  engine: TradingEngine;
  marketData: MarketDataPort;
  accountObservation: AccountObservationService | null;
  pullbackResearch: PullbackResearchService;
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
  const environment = readRuntimeEnvironment();
  const { executionMode, apiKey, apiSecret, liveMaxOrderUsdt, runtimeDbPath } = environment.trading;
  const repository = new SqliteTradingRepository({ path: runtimeDbPath });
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
      ? { orderSize: liveMaxOrderUsdt, maxOpenPositions: 1, lossLimitPercent: LOSS_LIMIT_MAX_PERCENT }
      : undefined,
    scheduler: new NodeScheduler(),
    stateRepository: repository,
  });
  let pullbackResearch: PullbackResearchService;
  try {
    pullbackResearch = createPullbackResearchService({
      marketData: new BinancePullbackResearchMarketDataAdapter(),
      repository: new SqlitePullbackResearchRepository({ path: runtimeDbPath }),
      scheduler: new NodePullbackResearchScheduler(),
      costBps: environment.strategyResearch.costBps,
      getUniverse: () => {
        const configuration = engine.snapshot().configuration;
        return {
          autoUniverse: configuration.autoUniverse,
          watchlist: [...configuration.watchlist],
        };
      },
    });
  } catch {
    pullbackResearch = createUnavailablePullbackResearchService(environment.strategyResearch.costBps);
  }
  pullbackResearch.ensureStarted();
  return { engine, marketData, accountObservation, pullbackResearch };
}
