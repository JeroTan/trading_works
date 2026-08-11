import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import {
  PULLBACK_STRATEGY_VERSION,
  type PullbackDecision,
  type PullbackResearchState,
  type PullbackSignal,
} from '../domain/pullback-research';
import type { PullbackResearchRepository } from '../ports/pullback-research-repository';

interface SqlitePullbackResearchRepositoryOptions {
  path?: string;
}

export class SqlitePullbackResearchRepository implements PullbackResearchRepository {
  private readonly database: DatabaseSync;

  constructor(options: SqlitePullbackResearchRepositoryOptions = {}) {
    const path = options.path ?? resolve('.trading-works', 'runtime.sqlite');
    if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true });
    this.database = new DatabaseSync(path);
    this.database.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      CREATE TABLE IF NOT EXISTS pullback_research_state (
        strategy_version TEXT PRIMARY KEY,
        state_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS pullback_research_signal (
        id TEXT PRIMARY KEY,
        strategy_version TEXT NOT NULL,
        symbol TEXT NOT NULL,
        variant TEXT NOT NULL,
        status TEXT NOT NULL,
        confirmed_at TEXT NOT NULL,
        signal_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS pullback_research_signal_status
        ON pullback_research_signal (strategy_version, status, confirmed_at);
      CREATE TABLE IF NOT EXISTS pullback_research_decision (
        strategy_version TEXT NOT NULL,
        symbol TEXT NOT NULL,
        variant TEXT NOT NULL,
        candle_time INTEGER NOT NULL,
        decision_json TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (strategy_version, symbol, variant)
      );
    `);
  }

  loadState() {
    const row = this.database.prepare(`
      SELECT state_json FROM pullback_research_state WHERE strategy_version = ?
    `).get(PULLBACK_STRATEGY_VERSION) as { state_json: string } | undefined;
    if (!row) return null;
    const state = parseJson<PullbackResearchState>(row.state_json, 'strategy-test state');
    if (state.version !== 1) throw new Error('Unsupported persisted strategy-test state.');
    return state;
  }

  saveState(state: PullbackResearchState) {
    this.database.prepare(`
      INSERT INTO pullback_research_state (strategy_version, state_json, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(strategy_version) DO UPDATE SET
        state_json = excluded.state_json,
        updated_at = excluded.updated_at
    `).run(PULLBACK_STRATEGY_VERSION, JSON.stringify(state), new Date().toISOString());
  }

  listSignals() {
    const rows = this.database.prepare(`
      SELECT signal_json FROM pullback_research_signal
      WHERE strategy_version = ?
      ORDER BY confirmed_at DESC, id DESC
    `).all(PULLBACK_STRATEGY_VERSION) as Array<{ signal_json: string }>;
    return rows.map((row) => parseJson<PullbackSignal>(row.signal_json, 'strategy-test result'));
  }

  saveSignal(signal: PullbackSignal) {
    this.database.prepare(`
      INSERT INTO pullback_research_signal (
        id, strategy_version, symbol, variant, status, confirmed_at, signal_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        status = excluded.status,
        signal_json = excluded.signal_json,
        updated_at = excluded.updated_at
    `).run(
      signal.id,
      signal.strategyVersion,
      signal.symbol,
      signal.variant,
      signal.status,
      signal.confirmedAt,
      JSON.stringify(signal),
      new Date().toISOString(),
    );
  }

  listDecisions() {
    const rows = this.database.prepare(`
      SELECT decision_json FROM pullback_research_decision
      WHERE strategy_version = ?
      ORDER BY updated_at DESC, symbol, variant
    `).all(PULLBACK_STRATEGY_VERSION) as Array<{ decision_json: string }>;
    return rows.map((row) => parseJson<PullbackDecision>(row.decision_json, 'strategy-test explanation'));
  }

  saveDecision(decision: PullbackDecision) {
    this.database.prepare(`
      INSERT INTO pullback_research_decision (
        strategy_version, symbol, variant, candle_time, decision_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(strategy_version, symbol, variant) DO UPDATE SET
        candle_time = excluded.candle_time,
        decision_json = excluded.decision_json,
        updated_at = excluded.updated_at
    `).run(
      decision.strategyVersion,
      decision.symbol,
      decision.variant,
      decision.candleTime,
      JSON.stringify(decision),
      decision.evaluatedAt,
    );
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
