export const LOSS_LIMIT_MIN_PERCENT = 1;
export const LOSS_LIMIT_MAX_PERCENT = 50;
export const LOSS_LIMIT_WARNING_PERCENT = 10;

export function needsHighLossLimitWarning(value: number) {
  return value > LOSS_LIMIT_WARNING_PERCENT;
}
