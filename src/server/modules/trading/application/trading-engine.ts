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
  advanceTrailingStop,
  advanceProfitGuard,
  calculateLossLimitDrawdownPercent,
  getPositionExitReason,
  hasReachedLossLimit,
  validateTradingConfiguration,
} from '../domain/trading-policy';
import { calculateEntryOrderSize } from '@/shared/domain/entry-sizing';
import type { ExecutionPort, ManualOrderRequest, OrderFill } from '../ports/execution';
import type { MarketDataPort, MarketQuote } from '../ports/market-data';
import type { SchedulerPort } from '../ports/scheduler';
import type { TradingStateRepository } from '../ports/trading-state-repository';

interface TradingEngineDependencies {
  marketData: MarketDataPort;
  execution: ExecutionPort;
  now?: () => Date;
  executionMode?: ExecutionMode;
  initialBalance?: number;
  scheduler?: SchedulerPort;
  cycleIntervalMs?: number;
  riskCeilings?: TradingRiskCeilings;
  stateRepository?: TradingStateRepository;
}

interface TradingRiskCeilings {
  orderSize: number;
  maxOpenPositions: number;
  lossLimitPercent: number;
}

export interface TradingEngine {
  start(): Promise<TradingSnapshot>;
  pause(): Promise<TradingSnapshot>;
  executeManualOrder(request: ManualOrderRequest): Promise<OrderFill>;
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
  private readonly cycleIntervalOverrideMs?: number;
  private readonly riskCeilings?: TradingRiskCeilings;
  private readonly stateRepository?: TradingStateRepository;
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
  private readonly volatilityCooldowns = new Map<string, number>();
  private activeCycle: Promise<TradingSnapshot> | null = null;
  private activeManualOrder: Promise<OrderFill> | null = null;
  private controlQueue: Promise<void> = Promise.resolve();

  constructor(dependencies: TradingEngineDependencies) {
    this.marketData = dependencies.marketData;
    this.execution = dependencies.execution;
    this.now = dependencies.now ?? (() => new Date());
    this.executionMode = dependencies.executionMode ?? 'paper';
    this.scheduler = dependencies.scheduler;
    this.cycleIntervalOverrideMs = dependencies.cycleIntervalMs;
    this.riskCeilings = dependencies.riskCeilings;
    this.stateRepository = dependencies.stateRepository;
    if (this.riskCeilings) {
      this.configuration = {
        ...this.configuration,
        orderSize: Math.min(this.configuration.orderSize, this.riskCeilings.orderSize),
        maxOpenPositions: Math.min(this.configuration.maxOpenPositions, this.riskCeilings.maxOpenPositions),
        lossLimitPercent: Math.min(this.configuration.lossLimitPercent, this.riskCeilings.lossLimitPercent),
      };
    }
    const restored = this.stateRepository?.loadTradingState(this.executionMode);
    if (restored) {
      this.configuration = validateTradingConfiguration({ ...defaultTradingConfiguration, ...restored.configuration });
      if (this.riskCeilings) {
        this.configuration = {
          ...this.configuration,
          orderSize: Math.min(this.configuration.orderSize, this.riskCeilings.orderSize),
          maxOpenPositions: Math.min(this.configuration.maxOpenPositions, this.riskCeilings.maxOpenPositions),
          lossLimitPercent: Math.min(this.configuration.lossLimitPercent, this.riskCeilings.lossLimitPercent),
        };
      }
      this.cashBalance = restored.cashBalance;
      this.startingEquity = restored.startingEquity;
      this.realizedPnl = restored.realizedPnl;
      this.positions = restored.positions.map((position) => ({ ...position }));
      this.activity = restored.activity.map((activity) => ({ ...activity }));
      this.startedAt = restored.startedAt;
      this.lastScanAt = restored.lastScanAt;
      this.haltReason = restored.haltReason;
      this.status = restored.status === 'halted' && this.positions.length > 0 ? 'halted' : 'paused';
      for (const cooldown of restored.volatilityCooldowns) {
        if (cooldown.expiresAtMs > this.now().getTime()) {
          this.volatilityCooldowns.set(cooldown.symbol, cooldown.expiresAtMs);
        }
      }
      if (this.positions.length > 0 || this.hasPendingExecution()) this.startRecoverySupervisor();
      this.persist();
      return;
    }
    this.cashBalance = dependencies.initialBalance ?? 1_000;
    this.startingEquity = this.cashBalance;
    this.persist();
    if (this.hasPendingExecution()) this.startRecoverySupervisor();
  }

  start() {
    return this.enqueueControl(() => this.startTransition());
  }

  pause() {
    return this.enqueueControl(() => this.pauseTransition());
  }

  executeManualOrder(request: ManualOrderRequest) {
    return this.enqueueControl(async () => {
      const operation = this.executeManualOrderTransition(request);
      this.activeManualOrder = operation;
      try {
        return await operation;
      } finally {
        this.activeManualOrder = null;
      }
    });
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
    this.persist();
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
    this.persist();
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
      if (this.positions.length > 0) this.ensureSchedule();
      this.record('session_paused', 'New entries paused by user. Risk exits remain monitored for open positions.');
      this.persist();
    }
    return this.snapshot();
  }

  private enqueueControl<T>(operation: () => Promise<T>) {
    const result = this.controlQueue.then(operation, operation);
    this.controlQueue = result.then(() => undefined, () => undefined);
    return result;
  }

  private async executeManualOrderTransition(request: ManualOrderRequest) {
    if (this.executionMode === 'mainnet-readonly') {
      throw new Error('Mainnet read-only mode cannot place a manual trade.');
    }
    if (this.activeCycle) await this.activeCycle;
    await this.reconcileExecutionFills();
    const symbol = normalizeManualSymbol(request.symbol);
    const quotes = await this.marketData.scanMarkets({
      universe: [symbol],
      lookbackMinutes: this.configuration.lookbackMinutes,
      includeSymbols: this.positions.map((position) => position.symbol),
    });
    const quote = quotes.find((item) => item.symbol === symbol);
    if (!quote || quote.symbol !== symbol || !(quote.price > 0)) {
      throw new Error(`${symbol} price is unavailable. No order was placed.`);
    }
    if (request.side === 'buy') {
      if (this.status === 'halted') throw new Error('Trading is stopped by the loss limit. Manual buys are blocked.');
      if (hasReachedLossLimit(this.lossLimitDrawdown(), this.configuration.lossLimitPercent)) {
        throw new Error('Stop-after-losing limit is reached. Manual buys are blocked.');
      }
      if (this.positions.some((position) => position.symbol === symbol)) {
        throw new Error(`${symbol} is already held. Buy-more orders are not supported yet.`);
      }
      if (this.positions.length >= this.configuration.maxOpenPositions) {
        throw new Error('Maximum open trades reached. Close one before buying another coin.');
      }
      const quoteAmount = request.quoteAmount === 'all' ? this.cashBalance : request.quoteAmount;
      requirePositiveAmount(quoteAmount, 'USDT amount');
      if (quoteAmount > this.cashBalance) {
        throw new Error(`Not enough USDT. Available: ${this.cashBalance.toFixed(2)} USDT.`);
      }
      const minimum = await this.execution.minimumBuyQuoteAmount?.(symbol) ?? 0;
      if (quoteAmount < minimum) {
        throw new Error(`${symbol} needs at least ${minimum.toFixed(2)} USDT.`);
      }
      const fill = await this.placeManagedOrder({
        side: 'buy',
        symbol,
        quoteAmount,
        referencePrice: quote.price,
      });
      await this.applyBuyFill(fill);
      this.ensureSchedule();
      return fill;
    }
    const position = this.positions.find((item) => item.symbol === symbol);
    if (!position) throw new Error(`${symbol} is not held by this app.`);
    const sellAll = request.baseQuantity === 'all';
    const baseQuantity = request.baseQuantity === 'all' ? position.baseQuantity : request.baseQuantity;
    requirePositiveAmount(baseQuantity, `${symbol.replace(/USDT$/, '')} amount`);
    if (baseQuantity > position.baseQuantity) {
      throw new Error(`Not enough ${symbol.replace(/USDT$/, '')}. Available: ${position.baseQuantity}.`);
    }
    const fill = await this.placeManagedOrder({
      side: 'sell',
      symbol,
      baseQuantity,
      referencePrice: quote.price,
    });
    if (sellAll) await this.applySellFill(fill, 'manual trade');
    else await this.applyPartialManualSellFill(fill);
    return fill;
  }

  private async placeManagedOrder(request: Parameters<ExecutionPort['placeOrder']>[0]) {
    try {
      return await this.execution.placeOrder(request);
    } catch (error) {
      if (this.hasPendingExecution()) this.ensureSchedule();
      throw error;
    }
  }

  configure(configuration: Partial<TradingConfiguration>) {
    const previousInterval = this.cycleIntervalMs();
    const next = validateTradingConfiguration({ ...this.configuration, ...configuration });
    this.enforceRiskCeilings(next);
    this.configuration = next;
    if (this.cancelSchedule && previousInterval !== this.cycleIntervalMs()) {
      this.stopSchedule();
      this.ensureSchedule();
    }
    this.persist();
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
    if (this.activeManualOrder) {
      try {
        await this.activeManualOrder;
      } catch {
        // Manual Order reports its own error; scheduled supervision continues.
      }
      return this.snapshot();
    }
    const supervisesExits = (this.status === 'paused' || this.status === 'halted')
      && (this.positions.length > 0 || this.hasPendingExecution());
    if (this.status !== 'running' && !supervisesExits) {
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
    } finally {
      this.persist();
    }
  }

  private async scanAndTrade() {
    await this.reconcileExecutionFills();
    if (this.status === 'paused' && this.positions.length === 0 && !this.hasPendingExecution()) {
      this.stopSchedule();
      return this.snapshot();
    }
    if (this.status === 'halted' && this.positions.length === 0) {
      this.stopSchedule();
      return this.snapshot();
    }
    const heldSymbols = this.positions.map((position) => position.symbol);
    const exitOnly = this.status !== 'running';
    const quotes = await this.marketData.scanMarkets({
      universe: exitOnly
        ? heldSymbols
        : this.configuration.autoUniverse
          ? 'auto'
          : this.configuration.watchlist,
      lookbackMinutes: this.configuration.lookbackMinutes,
      includeSymbols: heldSymbols,
    });
    this.latestQuotes = quotes;
    this.lastScanAt = this.timestamp();
    this.markPositions(quotes);

    if (exitOnly) {
      if (this.status === 'halted') {
        await this.liquidateHaltedPositions();
        return this.snapshot();
      }
      const pausedDrawdown = this.lossLimitDrawdown();
      if (hasReachedLossLimit(pausedDrawdown, this.configuration.lossLimitPercent)) {
        this.haltForLossLimit(pausedDrawdown);
        await this.liquidateHaltedPositions();
        return this.snapshot();
      }
      await this.closeTriggeredPositions();
      if (this.positions.length === 0) this.stopSchedule();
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

    const candidates = quotes
      .filter((quote) => quote.momentumPercent >= this.configuration.momentumTriggerPercent)
      .filter((quote) => !this.positions.some((position) => position.symbol === quote.symbol))
      .filter((quote) => this.claimVolatilityCooldown(quote.symbol))
      .sort((left, right) => right.momentumPercent - left.momentumPercent)
      .slice(0, Math.max(0, capacity));

    for (const quote of candidates) {
      if (this.status !== 'running') break;
      const dynamicOrderSize = calculateEntryOrderSize(this.configuration, this.cashBalance);
      const exchangeMinimum = this.configuration.positionSizingMode === 'dynamic'
        ? await this.execution.minimumBuyQuoteAmount?.(quote.symbol) ?? 0
        : 0;
      const entryOrderSize = Math.max(dynamicOrderSize, exchangeMinimum);
      if (entryOrderSize <= 0) break;
      if (entryOrderSize > this.configuration.orderSize || this.cashBalance < entryOrderSize) continue;
      const fill = await this.execution.placeOrder({
        side: 'buy',
        symbol: quote.symbol,
        quoteAmount: entryOrderSize,
        referencePrice: quote.price,
      });
      await this.applyBuyFill(fill);
    }
  }

  private async closeTriggeredPositions() {
    for (const position of [...this.positions]) {
      const exitReason = getPositionExitReason(position, this.configuration);
      if (!exitReason) continue;
      if (this.status === 'halted') break;
      await this.closePosition(position, exitReason);
    }
  }

  private markPositions(quotes: MarketQuote[]) {
    this.positions = this.positions.map((position) => {
      const quote = quotes.find((item) => item.symbol === position.symbol);
      if (!quote) return position;
      const currentValue = position.baseQuantity * quote.price;
      const unrealizedPnl = currentValue - position.quoteAmount;
      return advanceTrailingStop(advanceProfitGuard({
        ...position,
        currentPrice: quote.price,
        unrealizedPnl: roundMoney(unrealizedPnl),
        unrealizedPnlPercent: roundPercent((unrealizedPnl / position.quoteAmount) * 100),
      }), this.configuration);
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
    await this.applySellFill(fill, exitReason === 'profit guard' ? 'protected profit' : exitReason);
    this.setVolatilityCooldown(position.symbol);
  }

  private async reconcileExecutionFills() {
    const fills = await this.execution.reconcilePending?.() ?? [];
    for (const fill of fills) {
      if (fill.side === 'buy') await this.applyBuyFill(fill);
      else await this.applySellFill(fill, 'reconciled order');
    }
  }

  private async applyBuyFill(fill: Awaited<ReturnType<ExecutionPort['placeOrder']>>) {
    if (!this.positions.some((position) => position.symbol === fill.symbol)) {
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
        stopLossThresholdPercent: -this.configuration.stopLossPercent,
        takeProfitThresholdPercent: this.configuration.takeProfitPercent,
        trailingStopArmed: false,
        profitGuardArmed: false,
      });
      this.record('position_opened', `Opened ${fill.symbol} with ${formatUsdt(fill.quoteAmount)}.`);
      this.persist();
    }
    await this.execution.acknowledgeFill?.(fill);
  }

  private async applySellFill(fill: Awaited<ReturnType<ExecutionPort['placeOrder']>>, exitReason: string) {
    const position = this.positions.find((item) => item.symbol === fill.symbol);
    if (position) {
      const pnl = fill.quoteAmount - position.quoteAmount;
      this.cashBalance += fill.quoteAmount;
      this.realizedPnl += pnl;
      this.positions = this.positions.filter((item) => item.symbol !== position.symbol);
      this.record('position_closed', `Closed ${position.symbol} by ${exitReason} for ${formatSignedUsdt(pnl)}.`);
      this.persist();
    }
    await this.execution.acknowledgeFill?.(fill);
  }

  private async applyPartialManualSellFill(fill: Awaited<ReturnType<ExecutionPort['placeOrder']>>) {
    const position = this.positions.find((item) => item.symbol === fill.symbol);
    if (position) {
      const soldRatio = Math.min(1, fill.baseQuantity / position.baseQuantity);
      const releasedCost = position.quoteAmount * soldRatio;
      const pnl = fill.quoteAmount - releasedCost;
      const remainingBase = position.baseQuantity - fill.baseQuantity;
      const remainingCost = position.quoteAmount - releasedCost;
      this.cashBalance += fill.quoteAmount;
      this.realizedPnl += pnl;
      if (remainingBase <= 1e-12 || remainingCost <= 1e-8) {
        this.positions = this.positions.filter((item) => item.symbol !== position.symbol);
        this.record('position_closed', `Closed ${position.symbol} by manual trade for ${formatSignedUsdt(pnl)}.`);
      } else {
        const currentValue = remainingBase * fill.price;
        const unrealizedPnl = currentValue - remainingCost;
        this.positions = this.positions.map((item) => item.symbol === position.symbol ? {
          ...item,
          baseQuantity: remainingBase,
          quoteAmount: remainingCost,
          currentPrice: fill.price,
          unrealizedPnl: roundMoney(unrealizedPnl),
          unrealizedPnlPercent: roundPercent((unrealizedPnl / remainingCost) * 100),
        } : item);
        this.record('position_reduced', `Sold part of ${position.symbol} by manual trade for ${formatSignedUsdt(pnl)}.`);
      }
      this.persist();
    }
    await this.execution.acknowledgeFill?.(fill);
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

  private ensureSchedule() {
    if (!this.scheduler || this.cancelSchedule) return;
    this.cancelSchedule = this.scheduler.every(this.cycleIntervalMs(), async () => {
      await this.runCycle();
    });
  }

  private cycleIntervalMs() {
    return this.cycleIntervalOverrideMs
      ?? Math.max(5_000, (this.configuration.lookbackMinutes * 60_000) / this.configuration.recheckInterval);
  }

  private hasPendingExecution() {
    return this.execution.hasPendingOrders?.() ?? false;
  }

  private startRecoverySupervisor() {
    this.ensureSchedule();
    this.scheduler?.once?.(0, async () => {
      await this.runCycle();
    });
  }

  private claimVolatilityCooldown(symbol: string) {
    const now = this.now().getTime();
    if ((this.volatilityCooldowns.get(symbol) ?? 0) > now) return false;
    this.setVolatilityCooldown(symbol);
    return true;
  }

  private setVolatilityCooldown(symbol: string) {
    this.volatilityCooldowns.set(symbol, this.now().getTime() + this.configuration.lookbackMinutes * 60_000);
  }

  private persist() {
    this.stateRepository?.saveTradingState({
      version: 1,
      executionMode: this.executionMode,
      status: this.status,
      cashBalance: roundMoney(this.cashBalance),
      startingEquity: roundMoney(this.startingEquity),
      realizedPnl: roundMoney(this.realizedPnl),
      positions: this.positions.map((position) => ({ ...position })),
      configuration: { ...this.configuration, watchlist: [...this.configuration.watchlist] },
      activity: this.activity.map((activity) => ({ ...activity })),
      startedAt: this.startedAt,
      lastScanAt: this.lastScanAt,
      haltReason: this.haltReason,
      volatilityCooldowns: [...this.volatilityCooldowns].map(([symbol, expiresAtMs]) => ({ symbol, expiresAtMs })),
    });
  }

  private stopSchedule() {
    this.cancelSchedule?.();
    this.cancelSchedule = null;
  }
}

const roundMoney = (value: number) => Math.round(value * 100) / 100;

function normalizeManualSymbol(value: string) {
  const symbol = value.trim().toUpperCase();
  if (!/^[A-Z0-9]{2,16}USDT$/.test(symbol)) throw new Error('Manual trading supports Binance USDT pairs only.');
  return symbol;
}

function requirePositiveAmount(value: number, label: string) {
  if (!(value > 0) || !Number.isFinite(value)) throw new Error(`${label} must be greater than zero.`);
}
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
