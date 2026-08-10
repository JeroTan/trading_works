import type { Position, TradingConfiguration } from './trading-session';

export type PositionExitReason = 'take profit' | 'stop loss';

export function calculateLossLimitDrawdownPercent(startingEquity: number, currentEquity: number) {
  return startingEquity === 0 ? 0 : ((startingEquity - currentEquity) / startingEquity) * 100;
}

export function hasReachedLossLimit(drawdownPercent: number, lossLimitPercent: number) {
  return drawdownPercent >= lossLimitPercent;
}

export function getPositionExitReason(
  position: Position,
  configuration: Pick<TradingConfiguration, 'stopLossPercent' | 'takeProfitPercent'>,
): PositionExitReason | null {
  if (position.unrealizedPnlPercent >= configuration.takeProfitPercent) return 'take profit';
  if (position.unrealizedPnlPercent <= -configuration.stopLossPercent) return 'stop loss';
  return null;
}

export function validateTradingConfiguration(configuration: TradingConfiguration): TradingConfiguration {
  const ranges: Array<[keyof TradingConfiguration, number, number]> = [
    ['lossLimitPercent', 0.5, 50],
    ['orderSize', 10, 100_000],
    ['momentumTriggerPercent', 0.1, 100],
    ['lookbackMinutes', 1, 60],
    ['stopLossPercent', 0.1, 50],
    ['takeProfitPercent', 0.1, 200],
    ['maxOpenPositions', 1, 10],
  ];
  for (const [key, minimum, maximum] of ranges) {
    const value = configuration[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum) {
      throw new Error(`${key} must be between ${minimum} and ${maximum}.`);
    }
    if ((key === 'lookbackMinutes' || key === 'maxOpenPositions') && !Number.isInteger(value)) {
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
