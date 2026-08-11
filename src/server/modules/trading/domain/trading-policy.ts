import { LOSS_LIMIT_MAX_PERCENT, LOSS_LIMIT_MIN_PERCENT } from '@/shared/domain/loss-limit';

import type { Position, TradingConfiguration } from './trading-session';

export type PositionExitReason = 'take profit' | 'stop loss' | 'profit guard' | 'trailing stop';

export const PROFIT_GUARD_ACTIVATION_PERCENT = 0.5;
export const PROFIT_GUARD_FLOOR_PERCENT = 0.2;

export function calculateLossLimitDrawdownPercent(startingEquity: number, currentEquity: number) {
  return startingEquity === 0 ? 0 : ((startingEquity - currentEquity) / startingEquity) * 100;
}

export function hasReachedLossLimit(drawdownPercent: number, lossLimitPercent: number) {
  return drawdownPercent >= lossLimitPercent;
}

export function getPositionExitReason(
  position: Position,
  configuration: Pick<TradingConfiguration, 'trailingStopEnabled'>,
): PositionExitReason | null {
  if (position.unrealizedPnlPercent <= position.stopLossThresholdPercent) {
    return position.trailingStopArmed
      ? 'trailing stop'
      : position.profitGuardArmed
        ? 'profit guard'
        : 'stop loss';
  }
  if (!configuration.trailingStopEnabled && position.unrealizedPnlPercent >= position.takeProfitThresholdPercent) {
    return 'take profit';
  }
  return null;
}

export function advanceProfitGuard(position: Position) {
  if (position.profitGuardArmed || position.unrealizedPnlPercent < PROFIT_GUARD_ACTIVATION_PERCENT) {
    return position;
  }
  return {
    ...position,
    profitGuardArmed: true,
    stopLossThresholdPercent: Math.max(position.stopLossThresholdPercent, PROFIT_GUARD_FLOOR_PERCENT),
  };
}

export function advanceTrailingStop(
  position: Position,
  configuration: Pick<
    TradingConfiguration,
    'trailingStopEnabled' | 'trailingStopPercent' | 'trailingTakeProfitStepPercent'
  >,
) {
  if (!configuration.trailingStopEnabled || position.unrealizedPnlPercent < position.takeProfitThresholdPercent) {
    return position;
  }
  const takeProfitThresholdPercent = roundPercent(
    position.unrealizedPnlPercent + configuration.trailingTakeProfitStepPercent,
  );
  return {
    ...position,
    takeProfitThresholdPercent,
    stopLossThresholdPercent: roundPercent(takeProfitThresholdPercent - configuration.trailingStopPercent),
    trailingStopArmed: true,
  };
}

const roundPercent = (value: number) => Math.round(value * 100) / 100;

export function validateTradingConfiguration(configuration: TradingConfiguration): TradingConfiguration {
  if (configuration.positionSizingMode !== 'fixed' && configuration.positionSizingMode !== 'dynamic') {
    throw new Error('positionSizingMode must be fixed or dynamic.');
  }
  const ranges: Array<[keyof TradingConfiguration, number, number]> = [
    ['lossLimitPercent', LOSS_LIMIT_MIN_PERCENT, LOSS_LIMIT_MAX_PERCENT],
    ['orderSize', 10, 100_000],
    ['momentumTriggerPercent', 0.1, 100],
    ['lookbackMinutes', 1, 60],
    ['recheckInterval', 1, 60],
    ['stopLossPercent', 0.1, 50],
    ['takeProfitPercent', 0.1, 200],
    ['trailingStopPercent', 0.1, 50],
    ['trailingTakeProfitStepPercent', 0.1, 50],
    ['maxOpenPositions', 1, 10],
  ];
  for (const [key, minimum, maximum] of ranges) {
    const value = configuration[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum) {
      throw new Error(`${key} must be between ${minimum} and ${maximum}.`);
    }
    if ((key === 'lookbackMinutes' || key === 'recheckInterval' || key === 'maxOpenPositions') && !Number.isInteger(value)) {
      throw new Error(`${key} must be a whole number.`);
    }
  }
  const watchlist = [...new Set(configuration.watchlist.map((symbol) => symbol.trim().toUpperCase()).filter(Boolean))];
  if (!configuration.autoUniverse && watchlist.length === 0) throw new Error('Watchlist needs at least one market.');
  if (watchlist.some((symbol) => !/^[A-Z0-9]{1,16}USDT$/.test(symbol))) {
    throw new Error('Watchlist supports Binance USDT spot symbols only.');
  }
  return { ...configuration, watchlist };
}
