import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  PULLBACK_STRATEGY_VERSION,
  type PullbackDecision,
  type PullbackResearchState,
  type PullbackSignal,
} from '../domain/pullback-research';
import { SqlitePullbackResearchRepository } from './sqlite-pullback-research-repository';

const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

describe('SqlitePullbackResearchRepository', () => {
  it('keeps settings, test results, and latest explanations after restart', () => {
    const path = databasePath();
    const first = new SqlitePullbackResearchRepository({ path });
    first.saveState(state());
    first.saveSignal(signal());
    first.saveDecision(decision());
    first.close();

    const second = new SqlitePullbackResearchRepository({ path });
    expect(second.loadState()).toEqual(state());
    expect(second.listSignals()).toEqual([signal()]);
    expect(second.listDecisions()).toEqual([decision()]);
    second.close();
  });
});

function databasePath() {
  const directory = mkdtempSync(join(tmpdir(), 'trading-works-research-'));
  temporaryDirectories.push(directory);
  return join(directory, 'runtime.sqlite');
}

function state(): PullbackResearchState {
  return {
    version: 1,
    enabled: false,
    observationStartedAt: null,
    completedObservationSlots: 0,
    lastObservedCandleTime: null,
    lastEvaluationAt: null,
    lastError: null,
  };
}

function signal(): PullbackSignal {
  return {
    id: `${PULLBACK_STRATEGY_VERSION}:basic:BTCUSDT:1`,
    strategyVersion: PULLBACK_STRATEGY_VERSION,
    symbol: 'BTCUSDT',
    variant: 'basic',
    direction: 'up',
    status: 'open',
    armedAt: '2026-08-10T00:00:00.000Z',
    confirmedAt: '2026-08-10T00:15:00.000Z',
    entryAt: '2026-08-10T00:30:00.000Z',
    entryPrice: 100,
    stopPrice: 95,
    costBps: 30,
    exitAt: null,
    exitPrice: null,
    exitReason: null,
    grossReturnPercent: null,
    netReturnPercent: null,
    bestPointPercent: 0,
    worstPointPercent: 0,
    forwardNetReturnPercent: { oneHour: null, fourHours: null, twelveHours: null },
  };
}

function decision(): PullbackDecision {
  return {
    strategyVersion: PULLBACK_STRATEGY_VERSION,
    symbol: 'BTCUSDT',
    variant: 'basic',
    candleTime: 1,
    evaluatedAt: '2026-08-10T00:15:01.000Z',
    direction: 'up',
    reason: 'possible_test_buy',
  };
}
