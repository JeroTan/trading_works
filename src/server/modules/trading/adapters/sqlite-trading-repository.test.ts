import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { defaultTradingConfiguration } from '../domain/trading-session';
import type { PersistedOrderIntent } from '../ports/order-intent-repository';
import type { PersistedTradingState } from '../ports/trading-state-repository';
import { SqliteTradingRepository } from './sqlite-trading-repository';

const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

describe('SqliteTradingRepository', () => {
  it('restores Trading State after repository restart', () => {
    const path = databasePath();
    const first = new SqliteTradingRepository({ path });
    first.saveTradingState(state());
    first.close();

    const second = new SqliteTradingRepository({ path });
    expect(second.loadTradingState('paper')).toEqual(state());
    second.close();
  });

  it('keeps Order Intents durable until execution acknowledges them', () => {
    const repository = new SqliteTradingRepository({ path: databasePath() });
    const intent = orderIntent();

    repository.saveOrderIntent('mainnet-live', intent);
    expect(repository.listOrderIntents('mainnet-live')).toEqual([intent]);
    repository.removeOrderIntent('mainnet-live', intent.clientOrderId);
    expect(repository.listOrderIntents('mainnet-live')).toEqual([]);
    repository.close();
  });
});

function databasePath() {
  const directory = mkdtempSync(join(tmpdir(), 'trading-works-'));
  temporaryDirectories.push(directory);
  return join(directory, 'runtime.sqlite');
}

function state(): PersistedTradingState {
  return {
    version: 1,
    executionMode: 'paper',
    status: 'paused',
    cashBalance: 900,
    startingEquity: 1_000,
    realizedPnl: 0,
    positions: [],
    configuration: defaultTradingConfiguration,
    activity: [],
    startedAt: '2026-08-10T07:00:00.000Z',
    lastScanAt: null,
    haltReason: null,
    volatilityCooldowns: [{ symbol: 'BTCUSDT', expiresAtMs: 1_786_348_900_000 }],
  };
}

function orderIntent(): PersistedOrderIntent {
  return {
    clientOrderId: 'tw-order-1',
    request: { side: 'buy', symbol: 'BTCUSDT', quoteAmount: 10, referencePrice: 50_000 },
    createdAtMs: 1_786_348_800_000,
    fill: null,
  };
}
