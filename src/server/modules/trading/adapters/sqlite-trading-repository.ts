import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import type { ExecutionMode } from '../domain/trading-session';
import type { OrderIntentRepository, PersistedOrderIntent } from '../ports/order-intent-repository';
import type { PersistedTradingState, TradingStateRepository } from '../ports/trading-state-repository';

interface SqliteTradingRepositoryOptions {
  path?: string;
}

export class SqliteTradingRepository implements TradingStateRepository, OrderIntentRepository {
  private readonly database: DatabaseSync;

  constructor(options: SqliteTradingRepositoryOptions = {}) {
    const path = options.path ?? resolve('.trading-works', 'runtime.sqlite');
    if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true });
    this.database = new DatabaseSync(path);
    this.database.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      CREATE TABLE IF NOT EXISTS trading_state (
        execution_mode TEXT PRIMARY KEY,
        state_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS order_intent (
        scope TEXT NOT NULL,
        client_order_id TEXT NOT NULL,
        intent_json TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (scope, client_order_id)
      );
    `);
  }

  loadTradingState(executionMode: ExecutionMode) {
    const row = this.database
      .prepare('SELECT state_json FROM trading_state WHERE execution_mode = ?')
      .get(executionMode) as { state_json: string } | undefined;
    if (!row) return null;
    const state = parseJson<PersistedTradingState>(row.state_json, `trading state for ${executionMode}`);
    if (state.version !== 1 || state.executionMode !== executionMode) {
      throw new Error(`Unsupported persisted trading state for ${executionMode}.`);
    }
    return state;
  }

  saveTradingState(state: PersistedTradingState) {
    this.database.prepare(`
      INSERT INTO trading_state (execution_mode, state_json, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(execution_mode) DO UPDATE SET
        state_json = excluded.state_json,
        updated_at = excluded.updated_at
    `).run(state.executionMode, JSON.stringify(state), new Date().toISOString());
  }

  listOrderIntents(scope: string) {
    const rows = this.database
      .prepare('SELECT intent_json FROM order_intent WHERE scope = ? ORDER BY updated_at, client_order_id')
      .all(scope) as Array<{ intent_json: string }>;
    return rows.map((row) => parseJson<PersistedOrderIntent>(row.intent_json, `Order Intent in ${scope}`));
  }

  saveOrderIntent(scope: string, intent: PersistedOrderIntent) {
    this.database.prepare(`
      INSERT INTO order_intent (scope, client_order_id, intent_json, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(scope, client_order_id) DO UPDATE SET
        intent_json = excluded.intent_json,
        updated_at = excluded.updated_at
    `).run(scope, intent.clientOrderId, JSON.stringify(intent), new Date().toISOString());
  }

  removeOrderIntent(scope: string, clientOrderId: string) {
    this.database.prepare('DELETE FROM order_intent WHERE scope = ? AND client_order_id = ?').run(scope, clientOrderId);
  }

  close() {
    this.database.close();
  }
}

function parseJson<T>(json: string, label: string): T {
  try {
    return JSON.parse(json) as T;
  } catch {
    throw new Error(`Persisted ${label} is corrupted.`);
  }
}
