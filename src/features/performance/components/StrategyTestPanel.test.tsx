// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { PullbackResearchResponse } from '@/contracts/strategy-research';

import { StrategyTestPanel } from './StrategyTestPanel';

afterEach(cleanup);

describe('StrategyTestPanel', () => {
  it('explains observation-only results without requiring trading jargon', () => {
    render(<StrategyTestPanel snapshot={snapshot()} loading={false} pending={false} error={null} onToggle={vi.fn()} onRetry={vi.fn()} />);

    expect(screen.getByText('Observation only — this test cannot buy or sell.')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Basic check' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Extra activity check' })).toBeTruthy();
    expect(screen.getByText('Market is falling too strongly.')).toBeTruthy();
    expect(screen.getByRole('status', { name: 'Basic check: Profit average' }).textContent).toContain('+1.20%');
  });

  it('uses the visible On switch without touching trading controls', () => {
    const onToggle = vi.fn(async () => undefined);
    render(<StrategyTestPanel snapshot={snapshot()} loading={false} pending={false} error={null} onToggle={onToggle} onRetry={vi.fn()} />);

    fireEvent.click(screen.getByRole('checkbox', { name: /Strategy test/i }));

    expect(onToggle).toHaveBeenCalledWith(false);
  });

  it.each([
    ['possible_test_buy', 'All checks passed. A test buy was recorded.'],
    ['market_falling', 'Market is falling too strongly.'],
    ['dip_not_large_enough', 'Price has not fallen enough to count as a dip.'],
    ['recovery_not_started', 'Price has not started recovering.'],
    ['activity_too_low', 'Not enough trading activity.'],
    ['opportunity_expired', 'The opportunity expired.'],
    ['test_still_open', 'A previous test is still being watched.'],
    ['not_enough_history', 'Not enough past price information yet.'],
    ['data_unavailable', 'Could not check this coin yet. The app will try again.'],
    ['observation_resumed', 'App resumed after this chance began, so it was skipped to keep results fair.'],
  ] as const)('translates %s into beginner wording', (reason, expected) => {
    const data = snapshot();
    data.latestDecisions[0]!.reason = reason;
    data.blockedReasonSummaries = reason === 'possible_test_buy' ? [] : [{ reason, count: 1 }];

    render(<StrategyTestPanel snapshot={data} loading={false} pending={false} error={null} onToggle={vi.fn()} onRetry={vi.fn()} />);

    expect(screen.getAllByText(expected).length).toBeGreaterThan(0);
  });
});

function snapshot(): PullbackResearchResponse {
  return {
    enabled: true,
    mode: 'observation-only',
    strategyVersion: 'trend-pullback-v1',
    contextInterval: '1h',
    entryInterval: '15m',
    costBps: 30,
    lastEvaluationAt: '2026-08-10T12:16:00.000Z',
    lastError: null,
    variants: {
      basic: metrics('basic', { averageNetReturnPercent: 1.2, profitablePercent: 60, finishedTests: 10 }),
      activity: metrics('activity'),
    },
    recentTests: [],
    blockedReasonSummaries: [{ reason: 'market_falling', count: 1 }],
    latestDecisions: [{
      strategyVersion: 'trend-pullback-v1',
      symbol: 'BTCUSDT',
      variant: 'basic',
      candleTime: 1,
      evaluatedAt: '2026-08-10T12:16:00.000Z',
      direction: 'down',
      reason: 'market_falling',
    }],
  };
}

function metrics(variant: 'basic' | 'activity', overrides: Partial<PullbackResearchResponse['variants']['basic']> = {}) {
  return {
    variant,
    finishedTests: 0,
    openTests: 0,
    averageNetReturnPercent: 0,
    profitablePercent: 0,
    worstNetReturnPercent: 0,
    averageBestPointPercent: 0,
    averageWorstPointPercent: 0,
    observedDays: 0,
    qualifyingCoins: 0,
    medianCoinAveragePercent: 0,
    enoughResultsForReview: false,
    ...overrides,
  };
}
