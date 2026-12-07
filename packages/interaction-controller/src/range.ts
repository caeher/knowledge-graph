import { DEFAULT_RANGE } from './defaults.js';
import type { InteractionNumericRange } from './types.js';

export function isEmptyRange(range: InteractionNumericRange): boolean {
  return range.min === undefined && range.max === undefined;
}

export function resolveRange(
  range: InteractionNumericRange,
): InteractionNumericRange {
  if (isEmptyRange(range)) {
    return DEFAULT_RANGE;
  }
  const next: { min?: number; max?: number } = {};
  if (range.min !== undefined && Number.isFinite(range.min)) {
    next.min = range.min;
  }
  if (range.max !== undefined && Number.isFinite(range.max)) {
    next.max = range.max;
  }
  return isEmptyRange(next) ? DEFAULT_RANGE : next;
}

export function rangesEqual(
  left: InteractionNumericRange,
  right: InteractionNumericRange,
): boolean {
  return left.min === right.min && left.max === right.max;
}

export function inRange(
  value: number,
  range: InteractionNumericRange,
): boolean {
  if (range.min !== undefined && value < range.min) {
    return false;
  }
  if (range.max !== undefined && value > range.max) {
    return false;
  }
  return true;
}
