import { describe, expect, it, vi } from 'vitest';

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

  it('explains close-only retry instead of recommending restart after a halt', async () => {
    const service = createCompanionService({
      getSnapshot: () => ({
        ...snapshotFixture,
        status: 'halted',
        haltReason: 'Loss Limit reached (5.00%).',
        positions: [{
          symbol: 'BTCUSDT',
          entryPrice: 100,
          currentPrice: 94,
          baseQuantity: 1,
          quoteAmount: 100,
          openedAt: '2026-08-10T07:00:00.000Z',
          unrealizedPnl: -6,
          unrealizedPnlPercent: -6,
          stopLossThresholdPercent: -3,
          takeProfitThresholdPercent: 6,
          trailingStopArmed: false,
        }],
      }),
      agent: null,
    });

    const answer = await service.ask({ message: 'Why is it not trading?', history: [] });

    expect(answer.content).toContain('still closing');
    expect(answer.content).toContain('cannot start yet');
  });

  it.each([
    ['What markets are moving?', 'No market observations are available yet.'],
    ['Where will income go?', 'Selected Payout Destination is binance.'],
    ['Give me a summary.', 'Trading is paused in paper mode.'],
  ])('answers %s locally without blocking on AI', async (message, expected) => {
    const service = createCompanionService({ getSnapshot: () => snapshotFixture, agent: null });

    const answer = await service.ask({ message, history: [] });

    expect(answer.source).toBe('local');
    expect(answer.content).toContain(expected);
  });

  it('uses configured read-only agent for on-demand and proactive explanations', async () => {
    const agent = { answer: vi.fn(async () => ({ content: 'Observed status only; no action taken.' })) };
    const service = createCompanionService({
      getSnapshot: () => snapshotFixture,
      agent,
      now: () => new Date('2026-08-10T08:00:00.000Z'),
    });

    const answer = await service.ask({
      message: 'Why is it paused?',
      history: [{ role: 'assistant', content: 'Previous status.' }],
    });
    const review = await service.proactiveReview();

    expect(service.isConfigured()).toBe(true);
    expect(answer).toEqual({
      content: 'Observed status only; no action taken.',
      source: 'cloudflare',
      createdAt: '2026-08-10T08:00:00.000Z',
    });
    expect(review?.source).toBe('cloudflare');
    expect(agent.answer).toHaveBeenCalledTimes(2);
  });

  it('does not schedule a local proactive explanation without AI credentials', async () => {
    const service = createCompanionService({ getSnapshot: () => snapshotFixture, agent: null });

    await expect(service.proactiveReview()).resolves.toBeNull();
    expect(service.isConfigured()).toBe(false);
  });

  it('does not present Session Cash as production wallet money', async () => {
    const service = createCompanionService({
      getSnapshot: () => ({ ...snapshotFixture, executionMode: 'mainnet-readonly', cashBalance: 0, equity: 0 }),
      agent: null,
    });

    const answer = await service.ask({ message: 'How much money is in my wallet?', history: [] });

    expect(answer.content).toContain('real Binance balance is shown on the Trading page');
    expect(answer.content).toContain('Production Orders and transfers are locked');
    expect(answer.content).not.toContain('Equity is 0.00');
  });

  it('states that mainnet live automation uses real Spot Orders', async () => {
    const service = createCompanionService({
      getSnapshot: () => ({ ...snapshotFixture, executionMode: 'mainnet-live', cashBalance: 20, equity: 20 }),
      agent: null,
    });

    const answer = await service.ask({ message: 'What happens when I start trading?', history: [] });

    expect(answer.content).toContain('real Binance Spot Orders');
    expect(answer.content).toContain('Loss Limit');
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
