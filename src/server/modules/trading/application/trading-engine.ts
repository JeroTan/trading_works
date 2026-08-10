import {
  defaultTradingConfiguration,
  type ExecutionMode,
  type Position,
  type TradingActivity,
  type TradingConfiguration,
  type TradingSnapshot,
  type TradingStatus,
} from '../domain/trading-session';
import {
  calculateLossLimitDrawdownPercent,
  getPositionExitReason,
  hasReachedLossLimit,
  validateTradingConfiguration,
} from '../domain/trading-policy';
import type { ExecutionPort } from '../ports/execution';
import type { MarketDataPort, MarketQuote } from '../ports/market-data';
import type { SchedulerPort } from '../ports/scheduler';

interface TradingEngineDependencies {
  marketData: MarketDataPort;
  execution: ExecutionPort;
  now?: () => Date;
  executionMode?: ExecutionMode;
  initialBalance?: number;
  scheduler?: SchedulerPort;
  cycleIntervalMs?: number;
  riskCeilings?: TradingRiskCeilings;
}

interface TradingRiskCeilings {
  orderSize: number;
  maxOpenPositions: number;
  lossLimitPercent: number;
}

export interface TradingEngine {
  start(): Promise<TradingSnapshot>;
  pause(): Promise<TradingSnapshot>;
  synchronizeCashBalance(cashBalance: number): TradingSnapshot;
  configure(configuration: Partial<TradingConfiguration>): TradingSnapshot;
  snapshot(): TradingSnapshot;
  runCycle(): Promise<TradingSnapshot>;
}

export function createTradingEngine(dependencies: TradingEngineDependencies): TradingEngine {
  return new InMemoryTradingEngine(dependencies);
}

class InMemoryTradingEngine implements TradingEngine {
  private readonly marketData: MarketDataPort;
  private readonly execution: ExecutionPort;
  private readonly now: () => Date;
  private readonly executionMode: ExecutionMode;
  private readonly scheduler?: SchedulerPort;
  private readonly cycleIntervalMs: number;
  private readonly riskCeilings?: TradingRiskCeilings;
  private status: TradingStatus = 'paused';
  private cashBalance: number;
  private startingEquity: number;
  private realizedPnl = 0;
  private positions: Position[] = [];
  private configuration = { ...defaultTradingConfiguration };
  private latestQuotes: MarketQuote[] = [];
  private activity: TradingActivity[] = [];
  private startedAt: string | null = null;
  private lastScanAt: string | null = null;
  private haltReason: string | null = null;
  private cancelSchedule: (() => void) | null = null;
  private activeCycle: Promise<TradingSnapshot> | null = null;
  private controlQueue: Promise<void> = Promise.resolve();

  constructor(dependencies: TradingEngineDependencies) {
    this.marketData = dependencies.marketData;
    this.execution = dependencies.execution;
    this.now = dependencies.now ?? (() => new Date());
    this.executionMode = dependencies.executionMode ?? 'paper';
    this.scheduler = dependencies.scheduler;
    this.cycleIntervalMs = dependencies.cycleIntervalMs ?? 60_000;
    this.riskCeilings = dependencies.riskCeilings;
    if (this.riskCeilings) {
      this.configuration = {
        ...this.configuration,
        orderSize: Math.min(this.configuration.orderSize, this.riskCeilings.orderSize),
        maxOpenPositions: Math.min(this.configuration.maxOpenPositions, this.riskCeilings.maxOpenPositions),
        lossLimitPercent: Math.min(this.configuration.lossLimitPercent, this.riskCeilings.lossLimitPercent),
      };
    }
    this.cashBalance = dependencies.initialBalance ?? 1_000;
    this.startingEquity = this.cashBalance;
  }

  start() {
    return this.enqueueControl(() => this.startTransition());
  }

  pause() {
    return this.enqueueControl(() => this.pauseTransition());
  }

  synchronizeCashBalance(cashBalance: number) {
    if (this.executionMode !== 'mainnet-live') {
      throw new Error('Cash synchronization is available only in mainnet live mode.');
    }
    if (this.status === 'running') throw new Error('Pause Trading Session before synchronizing live cash.');
    if (!Number.isFinite(cashBalance) || cashBalance < 0) {
      throw new Error('Live cash balance must be a non-negative number.');
    }
    this.cashBalance = roundMoney(cashBalance);
    if (this.startedAt === null) this.startingEquity = this.cashBalance;
    return this.snapshot();
  }

  private async startTransition() {
    if (this.executionMode === 'mainnet-readonly') {
      throw new Error('Mainnet read-only mode cannot start a Trading Session.');
    }
    if (this.status === 'running') return this.snapshot();
    if (this.status === 'halted' && this.positions.length > 0) {
      throw new Error('Cannot start a new session while Loss Limit exits remain open.');
    }
    const startsNewSession = this.startedAt === null || this.status === 'halted';
    this.status = 'running';
    this.haltReason = null;
    if (startsNewSession) {
      this.startedAt = this.timestamp();
      this.startingEquity = this.calculateEquity();
      this.realizedPnl = 0;
    }
    this.record(
      'session_started',
      `${executionModeLabel(this.executionMode)} trading ${startsNewSession ? 'started' : 'resumed'}.`,
    );
    const snapshot = await this.runCycle();
    if (this.status === 'running' || (this.status === 'halted' && this.positions.length > 0)) this.ensureSchedule();
    return snapshot;
  }

  private async pauseTransition() {
    if (this.status === 'running') {
      this.status = 'paused';
      if (this.activeCycle) await this.activeCycle;
      try {
        await this.reconcileExecutionFills();
      } catch (error) {
        this.status = 'running';
        this.ensureSchedule();
        throw error;
      }
      this.stopSchedule();
      this.record('session_paused', 'Trading paused by user. Open positions remain visible but are not monitored while paused.');
    }
    return this.snapshot();
  }

  private enqueueControl(operation: () => Promise<TradingSnapshot>) {
    const result = this.controlQueue.then(operation, operation);
    this.controlQueue = result.then(() => undefined, () => undefined);
    return result;
  }

  configure(configuration: Partial<TradingConfiguration>) {
    const next = validateTradingConfiguration({ ...this.configuration, ...configuration });
    this.enforceRiskCeilings(next);
    this.configuration = next;
    return this.snapshot();
  }

  private enforceRiskCeilings(configuration: TradingConfiguration) {
    if (!this.riskCeilings) return;
    const ceilings: Array<[keyof TradingRiskCeilings, number]> = [
      ['orderSize', this.riskCeilings.orderSize],
      ['maxOpenPositions', this.riskCeilings.maxOpenPositions],
      ['lossLimitPercent', this.riskCeilings.lossLimitPercent],
    ];
    for (const [key, ceiling] of ceilings) {
      if (configuration[key] > ceiling) throw new Error(`${key} exceeds server risk ceiling of ${ceiling}.`);
    }
  }

  async runCycle() {
    if (this.status !== 'running' && !(this.status === 'halted' && this.positions.length > 0)) {
      return this.snapshot();
    }
    if (this.activeCycle) return this.activeCycle;

    this.activeCycle = this.performCycle();
    try {
      return await this.activeCycle;
    } finally {
      this.activeCycle = null;
    }
  }

  private async performCycle() {
    try {
      return await this.scanAndTrade();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown market-data error.';
      this.record('scan_failed', `Market scan failed. ${message}`);
      return this.snapshot();
    }
  }

  private async scanAndTrade() {
    await this.reconcileExecutionFills();
    if (this.isPaused()) return this.snapshot();
    if (this.status === 'halted' && this.positions.length === 0) {
      this.stopSchedule();
      return this.snapshot();
    }
    const heldSymbols = this.positions.map((position) => position.symbol);
    const exitOnly = this.status === 'halted';
    const quotes = await this.marketData.scanMarkets({
      universe: exitOnly
        ? heldSymbols
        : this.configuration.autoUniverse
          ? 'auto'
          : this.configuration.watchlist,
      lookbackMinutes: this.configuration.lookbackMinutes,
      includeSymbols: heldSymbols,
    });
    if (this.isPaused()) return this.snapshot();
    this.latestQuotes = quotes;
    this.lastScanAt = this.timestamp();
    this.markPositions(quotes);

    if (exitOnly) {
      await this.liquidateHaltedPositions();
      return this.snapshot();
    }

    const drawdownPercent = this.lossLimitDrawdown();
    if (hasReachedLossLimit(drawdownPercent, this.configuration.lossLimitPercent)) {
      this.haltForLossLimit(drawdownPercent);
      await this.liquidateHaltedPositions();
      return this.snapshot();
    }

    await this.closeTriggeredPositions();
    if (this.status !== 'running') return this.snapshot();
    const postExitDrawdownPercent = this.lossLimitDrawdown();
    if (hasReachedLossLimit(postExitDrawdownPercent, this.configuration.lossLimitPercent)) {
      this.haltForLossLimit(postExitDrawdownPercent);
      await this.liquidateHaltedPositions();
      return this.snapshot();
    }
    await this.openTriggeredPositions(quotes);
    if (this.status === 'running') this.record('scan_completed', `Checked ${quotes.length} eligible markets.`);
    return this.snapshot();
  }

  snapshot(): TradingSnapshot {
    const equity = this.calculateEquity();
    return {
      status: this.status,
      executionMode: this.executionMode,
      cashBalance: roundMoney(this.cashBalance),
      equity: roundMoney(equity),
      startingEquity: roundMoney(this.startingEquity),
      realizedPnl: roundMoney(this.realizedPnl),
      returnPercent: this.startingEquity === 0 ? 0 : roundPercent(((equity - this.startingEquity) / this.startingEquity) * 100),
      positions: this.positions.map((position) => ({ ...position })),
      configuration: { ...this.configuration, watchlist: [...this.configuration.watchlist] },
      latestQuotes: this.latestQuotes.map((quote) => ({ ...quote })),
      activity: this.activity.map((item) => ({ ...item })),
      startedAt: this.startedAt,
      lastScanAt: this.lastScanAt,
      haltReason: this.haltReason,
    };
  }

  private async openTriggeredPositions(quotes: MarketQuote[]) {
    const capacity = this.configuration.maxOpenPositions - this.positions.length;
    if (capacity <= 0) return;

    const candidates = quotes
      .filter((quote) => quote.momentumPercent >= this.configuration.momentumTriggerPercent)
      .filter((quote) => !this.positions.some((position) => position.symbol === quote.symbol))
      .sort((left, right) => right.momentumPercent - left.momentumPercent)
      .slice(0, capacity);

    for (const quote of candidates) {
      if (this.status !== 'running') break;
      if (this.cashBalance < this.configuration.orderSize) break;
      const fill = await this.execution.placeOrder({
        side: 'buy',
        symbol: quote.symbol,
        quoteAmount: this.configuration.orderSize,
        referencePrice: quote.price,
      });
      this.applyBuyFill(fill);
    }
  }

  private async closeTriggeredPositions() {
    for (const position of [...this.positions]) {
      const exitReason = getPositionExitReason(position, this.configuration);
      if (!exitReason) continue;
      if (this.status !== 'running') break;
      await this.closePosition(position, exitReason);
    }
  }

  private markPositions(quotes: MarketQuote[]) {
    this.positions = this.positions.map((position) => {
      const quote = quotes.find((item) => item.symbol === position.symbol);
      if (!quote) return position;
      const currentValue = position.baseQuantity * quote.price;
      const unrealizedPnl = currentValue - position.quoteAmount;
      return {
        ...position,
        currentPrice: quote.price,
        unrealizedPnl: roundMoney(unrealizedPnl),
        unrealizedPnlPercent: roundPercent((unrealizedPnl / position.quoteAmount) * 100),
      };
    });
  }

  private lossLimitDrawdown() {
    return calculateLossLimitDrawdownPercent(this.startingEquity, this.calculateEquity());
  }

  private haltForLossLimit(drawdownPercent: number) {
    const formattedDrawdown = roundPercent(drawdownPercent).toFixed(2);
    this.status = 'halted';
    this.haltReason = `Loss Limit reached (${formattedDrawdown}%).`;
    this.record('session_halted', `${this.haltReason} Closing positions; no new orders will be placed.`);
    if (this.positions.length === 0) this.stopSchedule();
  }

  private async liquidateHaltedPositions() {
    for (const position of [...this.positions]) {
      try {
        await this.closePosition(position, 'Loss Limit');
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown execution error.';
        this.record('scan_failed', `Loss Limit exit failed for ${position.symbol}. ${message}`);
      }
    }
    if (this.positions.length === 0) this.stopSchedule();
  }

  private async closePosition(position: Position, exitReason: string) {
    const fill = await this.execution.placeOrder({
      side: 'sell',
      symbol: position.symbol,
      baseQuantity: position.baseQuantity,
      referencePrice: position.currentPrice,
    });
    this.applySellFill(fill, exitReason);
  }

  private async reconcileExecutionFills() {
    const fills = await this.execution.reconcilePending?.() ?? [];
    for (const fill of fills) {
      if (fill.side === 'buy') this.applyBuyFill(fill);
      else this.applySellFill(fill, 'reconciled order');
    }
  }

  private applyBuyFill(fill: Awaited<ReturnType<ExecutionPort['placeOrder']>>) {
    if (this.positions.some((position) => position.symbol === fill.symbol)) return;
    this.cashBalance -= fill.quoteAmount;
    this.positions.push({
      symbol: fill.symbol,
      entryPrice: fill.price,
      currentPrice: fill.price,
      baseQuantity: fill.baseQuantity,
      quoteAmount: fill.quoteAmount,
      openedAt: fill.filledAt,
      unrealizedPnl: 0,
      unrealizedPnlPercent: 0,
    });
    this.record('position_opened', `Opened ${fill.symbol} with ${formatUsdt(fill.quoteAmount)}.`);
  }

  private applySellFill(fill: Awaited<ReturnType<ExecutionPort['placeOrder']>>, exitReason: string) {
    const position = this.positions.find((item) => item.symbol === fill.symbol);
    if (!position) return;
    const pnl = fill.quoteAmount - position.quoteAmount;
    this.cashBalance += fill.quoteAmount;
    this.realizedPnl += pnl;
    this.positions = this.positions.filter((item) => item.symbol !== position.symbol);
    this.record('position_closed', `Closed ${position.symbol} by ${exitReason} for ${formatSignedUsdt(pnl)}.`);
  }

  private calculateEquity() {
    return this.cashBalance + this.positions.reduce((total, position) => total + position.baseQuantity * position.currentPrice, 0);
  }

  private record(type: TradingActivity['type'], message: string) {
    const occurredAt = this.timestamp();
    this.activity = [{ id: `${occurredAt}-${this.activity.length}`, type, message, occurredAt }, ...this.activity].slice(0, 30);
  }

  private timestamp() {
    return this.now().toISOString();
  }

  private isPaused() {
    return this.status === 'paused';
  }

  private ensureSchedule() {
    if (!this.scheduler || this.cancelSchedule) return;
    this.cancelSchedule = this.scheduler.every(this.cycleIntervalMs, async () => {
      await this.runCycle();
    });
  }

  private stopSchedule() {
    this.cancelSchedule?.();
    this.cancelSchedule = null;
  }
}

const roundMoney = (value: number) => Math.round(value * 100) / 100;
const roundPercent = (value: number) => Math.round(value * 100) / 100;
const formatUsdt = (value: number) => `${roundMoney(value).toFixed(2)} USDT`;
const formatSignedUsdt = (value: number) => `${value >= 0 ? '+' : ''}${roundMoney(value).toFixed(2)} USDT`;
const executionModeLabel = (mode: ExecutionMode) => mode === 'paper'
  ? 'Paper'
  : mode === 'testnet'
    ? 'Testnet'
    : mode === 'mainnet-live'
      ? 'Mainnet live'
      : 'Mainnet read-only';
