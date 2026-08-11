import {
  AI_REVIEW_INTERVAL_MS,
  BINANCE_API_KEY,
  BINANCE_API_SECRET,
  BINANCE_EXECUTION_MODE,
  BINANCE_LIVE_MAX_ORDER_USDT,
  CLOUDFLARE_ACCOUNT_ID,
  CLOUDFLARE_AI_MODEL,
  CLOUDFLARE_API_TOKEN,
  SHADOW_PULLBACK_COST_BPS,
  TRADING_RUNTIME_DB_PATH,
} from 'astro:env/server';

export interface RuntimeEnvironment {
  trading: {
    executionMode: 'paper' | 'testnet' | 'mainnet-readonly' | 'mainnet-live';
    apiKey: string;
    apiSecret: string;
    liveMaxOrderUsdt: number;
    runtimeDbPath: string;
  };
  companion: {
    accountId: string;
    apiToken: string;
    model: string;
    reviewIntervalMs: number;
  };
  strategyResearch: {
    costBps: number;
  };
}

export function readRuntimeEnvironment(): RuntimeEnvironment {
  return {
    trading: {
      executionMode: BINANCE_EXECUTION_MODE,
      apiKey: BINANCE_API_KEY?.trim() ?? '',
      apiSecret: BINANCE_API_SECRET?.trim() ?? '',
      liveMaxOrderUsdt: BINANCE_LIVE_MAX_ORDER_USDT,
      runtimeDbPath: TRADING_RUNTIME_DB_PATH.trim() || '.trading-works/runtime.sqlite',
    },
    companion: {
      accountId: CLOUDFLARE_ACCOUNT_ID?.trim() ?? '',
      apiToken: CLOUDFLARE_API_TOKEN?.trim() ?? '',
      model: CLOUDFLARE_AI_MODEL.trim(),
      reviewIntervalMs: AI_REVIEW_INTERVAL_MS,
    },
    strategyResearch: {
      costBps: SHADOW_PULLBACK_COST_BPS,
    },
  };
}
