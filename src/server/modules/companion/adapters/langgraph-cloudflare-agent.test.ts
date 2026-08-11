import { describe, expect, it } from 'vitest';

import { createReadOnlyCompanionTools } from './langgraph-cloudflare-agent';
import { defaultTradingConfiguration, type TradingSnapshot } from '../../trading/domain/trading-session';
import type { MarketDataPort } from '../../trading/ports/market-data';
import { createManualTradeProposalBook } from '../../manual-trading/application/manual-trade-proposal-book';

describe('LangGraph companion tools', () => {
  it('exposes observation tools without trading or money actions', () => {
    const tools = createReadOnlyCompanionTools(
      () => ({}) as TradingSnapshot,
      {} as MarketDataPort,
    );

    expect(tools.map((tool) => tool.name)).toEqual([
      'get_trading_session',
      'get_market_watch',
      'explain_risk_settings',
    ]);
    expect(tools.map((tool) => tool.name).join(' ')).not.toMatch(/trade|order|transfer|configure|start|pause/);
  });

  it('returns bounded session observations without exposing a command path', async () => {
    const tools = createReadOnlyCompanionTools(
      () => snapshotFixture,
      {} as MarketDataPort,
    );

    const observation = JSON.parse(String(await invokeTool(tools[0], {})));

    expect(observation).toMatchObject({
      status: 'paused',
      executionMode: 'testnet',
      equity: 1_000,
      positions: [],
      configuration: { lossLimitPercent: 5 },
    });
    expect(observation).not.toHaveProperty('apiKey');
    expect(observation).not.toHaveProperty('apiSecret');
  });

  it('normalizes requested symbols before read-only market inspection', async () => {
    let receivedUniverse: 'auto' | string[] | null = null;
    const marketData: MarketDataPort = {
      async scanMarkets(request) {
        receivedUniverse = request.universe;
        return [];
      },
      async getCandles() {
        return [];
      },
    };
    const tools = createReadOnlyCompanionTools(() => snapshotFixture, marketData);

    const result = await invokeTool(tools[1], { symbols: ['btcusdt'] });

    expect(JSON.parse(String(result))).toEqual([]);
    expect(receivedUniverse).toEqual(['BTCUSDT']);
  });

  it('prepares a structured trade proposal without placing an Order', async () => {
    const book = createManualTradeProposalBook({ createId: () => 'proposal-ai-1' });
    const tools = createReadOnlyCompanionTools(
      () => snapshotFixture,
      {} as MarketDataPort,
      book,
    );

    const result = JSON.parse(String(await invokeTool(tools[3], {
      fromAsset: 'USDT',
      toAsset: 'BTC',
      amount: 'all in',
    })));

    expect(tools[3]?.name).toBe('prepare_spot_trade');
    expect(result).toMatchObject({
      id: 'proposal-ai-1',
      status: 'needs-confirmation',
      action: 'buy',
      fromAsset: 'USDT',
      toAsset: 'BTC',
      amount: { kind: 'all' },
    });
    expect(book.get('proposal-ai-1')).toEqual(result);
  });
});

const snapshotFixture: TradingSnapshot = {
  status: 'paused',
  executionMode: 'testnet',
  cashBalance: 1_000,
  equity: 1_000,
  startingEquity: 1_000,
  realizedPnl: 0,
  returnPercent: 0,
  positions: [],
  configuration: defaultTradingConfiguration,
  latestQuotes: [],
  activity: [],
  startedAt: null,
  lastScanAt: null,
  haltReason: null,
};

const invokeTool = (candidate: unknown, input: unknown) =>
  (candidate as { invoke(value: unknown): Promise<unknown> }).invoke(input);
