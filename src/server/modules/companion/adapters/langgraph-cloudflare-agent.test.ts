import { describe, expect, it } from 'vitest';

import { createReadOnlyCompanionTools } from './langgraph-cloudflare-agent';
import type { TradingSnapshot } from '../../trading/domain/trading-session';
import type { MarketDataPort } from '../../trading/ports/market-data';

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
});
