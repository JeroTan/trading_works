import type {
  MarketDirection,
  PullbackDecisionReason,
  PullbackResearchCandle,
  PullbackSetupEvaluation,
  PullbackSignal,
} from './pullback-research';

const FIFTEEN_MINUTES_SECONDS = 15 * 60;
const ONE_HOUR_MS = 60 * 60_000;
const FOUR_HOURS_MS = 4 * ONE_HOUR_MS;
const TWELVE_HOURS_MS = 12 * ONE_HOUR_MS;

export function completedCandles(candles: PullbackResearchCandle[], intervalSeconds: number, nowMs: number) {
  return candles.filter((candle) => (candle.time + intervalSeconds) * 1_000 <= nowMs);
}

export function classifyMarketDirection(candles: PullbackResearchCandle[]): MarketDirection {
  if (candles.length < 60) return 'unknown';
  const closes = candles.map((candle) => candle.close);
  const shortAverage = exponentialMovingAverageSeries(closes, 20);
  const longAverage = exponentialMovingAverageSeries(closes, 50);
  const currentShort = shortAverage.at(-1);
  const previousShort = shortAverage.at(-4);
  const currentLong = longAverage.at(-1);
  const adx = averageDirectionalIndex(candles, 14);
  if (currentShort === null || currentShort === undefined || previousShort === null || previousShort === undefined) return 'unknown';
  if (currentLong === null || currentLong === undefined || adx === null) return 'unknown';
  if (currentShort > currentLong && currentShort > previousShort) return 'up';
  if (adx < 20) return 'sideways';
  return 'down';
}

export function evaluatePullbackSetup(
  candles: PullbackResearchCandle[],
  direction: MarketDirection,
): PullbackSetupEvaluation {
  const confirmation = candles.at(-1) ?? null;
  const candleTime = confirmation?.time ?? 0;
  const blocked = (reason: PullbackDecisionReason): PullbackSetupEvaluation => ({
    direction,
    candleTime,
    armedCandle: null,
    confirmationCandle: confirmation,
    stopPrice: null,
    decisions: { basic: reason, activity: reason },
  });
  if (candles.length < 23 || !confirmation) return blocked('not_enough_history');
  if (direction === 'unknown') return blocked('not_enough_history');
  if (direction === 'down') return blocked('market_falling');

  const rsi = relativeStrengthIndexSeries(candles.map((candle) => candle.close), 2);
  const confirmationIndex = candles.length - 1;
  const armedIndexes = [confirmationIndex - 1, confirmationIndex - 2, confirmationIndex - 3]
    .filter((index) => index >= 0 && (rsi[index] ?? 100) < 10);
  if (!armedIndexes.length) {
    const expiredIndex = confirmationIndex - 4;
    return blocked(expiredIndex >= 0 && (rsi[expiredIndex] ?? 100) < 10
      ? 'opportunity_expired'
      : 'dip_not_large_enough');
  }
  const armedIndex = Math.max(...armedIndexes);
  const armedCandle = candles[armedIndex] ?? null;
  const previous = candles[confirmationIndex - 1];
  if (!armedCandle || !previous || confirmation.close <= previous.high) {
    return {
      ...blocked('recovery_not_started'),
      armedCandle,
    };
  }
  const stopPrice = Math.min(...candles.slice(armedIndex, confirmationIndex + 1).map((candle) => candle.low));
  const previousVolumes = candles.slice(Math.max(0, confirmationIndex - 20), confirmationIndex).map((candle) => candle.volume);
  const enoughActivity = previousVolumes.length === 20 && confirmation.volume >= median(previousVolumes);
  return {
    direction,
    candleTime,
    armedCandle,
    confirmationCandle: confirmation,
    stopPrice,
    decisions: {
      basic: 'possible_test_buy',
      activity: enoughActivity ? 'possible_test_buy' : 'activity_too_low',
    },
  };
}

export function updateSignalFromCandles(signal: PullbackSignal, candles: PullbackResearchCandle[]): PullbackSignal {
  const ordered = [...candles].sort((left, right) => left.time - right.time);
  const entryMs = Date.parse(signal.entryAt);
  const relevant = ordered.filter((candle) => candle.time * 1_000 >= entryMs);
  if (!relevant.length) return signal;

  const excursionCandles = signal.exitAt
    ? relevant.filter((candle) => (candle.time + FIFTEEN_MINUTES_SECONDS) * 1_000 <= Date.parse(signal.exitAt!))
    : relevant;
  const bestPrice = Math.max(signal.entryPrice, ...excursionCandles.map((candle) => candle.high));
  const worstPrice = Math.min(signal.entryPrice, ...excursionCandles.map((candle) => candle.low));
  let next: PullbackSignal = {
    ...signal,
    bestPointPercent: percentChange(signal.entryPrice, bestPrice),
    worstPointPercent: percentChange(signal.entryPrice, worstPrice),
    forwardNetReturnPercent: {
      oneHour: forwardReturn(relevant, signal, ONE_HOUR_MS),
      fourHours: forwardReturn(relevant, signal, FOUR_HOURS_MS),
      twelveHours: forwardReturn(relevant, signal, TWELVE_HOURS_MS),
    },
  };
  if (signal.status === 'finished') return next;

  const rsi = relativeStrengthIndexSeries(ordered.map((candle) => candle.close), 2);
  for (const candle of relevant) {
    const candleIndex = ordered.indexOf(candle);
    const candleCloseMs = (candle.time + FIFTEEN_MINUTES_SECONDS) * 1_000;
    if (candle.low <= signal.stopPrice) {
      return finishSignal(next, candleCloseMs, signal.stopPrice, 'safety_stop');
    }
    if ((rsi[candleIndex] ?? 0) > 90) {
      return finishSignal(next, candleCloseMs, candle.close, 'strong_recovery');
    }
    if (candleCloseMs >= entryMs + TWELVE_HOURS_MS) {
      return finishSignal(next, candleCloseMs, candle.close, 'time_limit');
    }
  }
  return next;
}

export function relativeStrengthIndexSeries(values: number[], period: number): Array<number | null> {
  const result: Array<number | null> = Array.from({ length: values.length }, () => null);
  if (period < 1 || values.length <= period) return result;
  let gains = 0;
  let losses = 0;
  for (let index = 1; index <= period; index += 1) {
    const change = (values[index] ?? 0) - (values[index - 1] ?? 0);
    gains += Math.max(0, change);
    losses += Math.max(0, -change);
  }
  let averageGain = gains / period;
  let averageLoss = losses / period;
  result[period] = rsiValue(averageGain, averageLoss);
  for (let index = period + 1; index < values.length; index += 1) {
    const change = (values[index] ?? 0) - (values[index - 1] ?? 0);
    averageGain = (averageGain * (period - 1) + Math.max(0, change)) / period;
    averageLoss = (averageLoss * (period - 1) + Math.max(0, -change)) / period;
    result[index] = rsiValue(averageGain, averageLoss);
  }
  return result;
}

function exponentialMovingAverageSeries(values: number[], period: number): Array<number | null> {
  const result: Array<number | null> = Array.from({ length: values.length }, () => null);
  if (values.length < period) return result;
  let current = values.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
  result[period - 1] = current;
  const multiplier = 2 / (period + 1);
  for (let index = period; index < values.length; index += 1) {
    current = ((values[index] ?? current) - current) * multiplier + current;
    result[index] = current;
  }
  return result;
}

function averageDirectionalIndex(candles: PullbackResearchCandle[], period: number) {
  if (candles.length < period * 2 + 1) return null;
  const trueRanges: number[] = [];
  const positiveMoves: number[] = [];
  const negativeMoves: number[] = [];
  for (let index = 1; index < candles.length; index += 1) {
    const current = candles[index];
    const previous = candles[index - 1];
    if (!current || !previous) continue;
    trueRanges.push(Math.max(
      current.high - current.low,
      Math.abs(current.high - previous.close),
      Math.abs(current.low - previous.close),
    ));
    const upMove = current.high - previous.high;
    const downMove = previous.low - current.low;
    positiveMoves.push(upMove > downMove && upMove > 0 ? upMove : 0);
    negativeMoves.push(downMove > upMove && downMove > 0 ? downMove : 0);
  }
  let smoothedRange = sum(trueRanges.slice(0, period));
  let smoothedPositive = sum(positiveMoves.slice(0, period));
  let smoothedNegative = sum(negativeMoves.slice(0, period));
  const dxValues: number[] = [];
  for (let index = period - 1; index < trueRanges.length; index += 1) {
    if (index >= period) {
      smoothedRange = smoothedRange - smoothedRange / period + (trueRanges[index] ?? 0);
      smoothedPositive = smoothedPositive - smoothedPositive / period + (positiveMoves[index] ?? 0);
      smoothedNegative = smoothedNegative - smoothedNegative / period + (negativeMoves[index] ?? 0);
    }
    const positiveIndex = smoothedRange === 0 ? 0 : (smoothedPositive / smoothedRange) * 100;
    const negativeIndex = smoothedRange === 0 ? 0 : (smoothedNegative / smoothedRange) * 100;
    const denominator = positiveIndex + negativeIndex;
    dxValues.push(denominator === 0 ? 0 : (Math.abs(positiveIndex - negativeIndex) / denominator) * 100);
  }
  if (dxValues.length < period) return null;
  let adx = sum(dxValues.slice(0, period)) / period;
  for (const dx of dxValues.slice(period)) adx = (adx * (period - 1) + dx) / period;
  return adx;
}

function finishSignal(
  signal: PullbackSignal,
  exitAtMs: number,
  exitPrice: number,
  exitReason: PullbackSignal['exitReason'],
): PullbackSignal {
  const grossReturnPercent = percentChange(signal.entryPrice, exitPrice);
  return {
    ...signal,
    status: 'finished',
    exitAt: new Date(exitAtMs).toISOString(),
    exitPrice,
    exitReason,
    grossReturnPercent,
    netReturnPercent: grossReturnPercent - signal.costBps / 100,
  };
}

function forwardReturn(candles: PullbackResearchCandle[], signal: PullbackSignal, horizonMs: number) {
  const target = Date.parse(signal.entryAt) + horizonMs;
  const candle = candles.find((item) => (item.time + FIFTEEN_MINUTES_SECONDS) * 1_000 >= target);
  return candle ? percentChange(signal.entryPrice, candle.close) - signal.costBps / 100 : null;
}

function rsiValue(averageGain: number, averageLoss: number) {
  if (averageLoss === 0) return averageGain === 0 ? 50 : 100;
  if (averageGain === 0) return 0;
  return 100 - 100 / (1 + averageGain / averageLoss);
}

function median(values: number[]) {
  const ordered = [...values].sort((left, right) => left - right);
  const middle = Math.floor(ordered.length / 2);
  return ordered.length % 2
    ? ordered[middle] ?? 0
    : ((ordered[middle - 1] ?? 0) + (ordered[middle] ?? 0)) / 2;
}

function percentChange(start: number, end: number) {
  return start > 0 ? ((end - start) / start) * 100 : 0;
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
