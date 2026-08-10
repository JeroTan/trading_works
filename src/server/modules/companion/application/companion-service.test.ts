import { describe, expect, it } from 'vitest';

import { createCompanionService } from './companion-service';
import { defaultTradingConfiguration, type TradingSnapshot } from '../../trading/domain/trading-session';

describe('CompanionService', () => {
  it('explains current risk locally when Cloudflare credentials are not configured', async () => {
    const service = createCompanionService({
      getSnapshot: () => snapshotFixture,
      agent: null,
      now: () => new Date('2026-08-10T08:00:00.000Z'),
    });

    const answer = await service.ask({ message: 'How much risk am I taking?', history: [] });

    expect(answer.source).toBe('local');
    expect(answer.content).toContain('5% Loss Limit');
    expect(answer.content).toContain('3% Stop Loss');
    expect(answer.content).toContain('not investment advice');
  });
});

const snapshotFixture: TradingSnapshot = {
  status: 'paused',
  executionMode: 'paper',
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
