import type { GraphViewSizeScale } from './types.js';

function interpolate(t: number, minOut: number, maxOut: number): number {
  if (!Number.isFinite(t)) {
    return minOut;
  }
  const clamped = Math.min(1, Math.max(0, t));
  return minOut + clamped * (maxOut - minOut);
}

function linearT(value: number, min: number, max: number): number {
  if (max <= min) {
    return 0.5;
  }
  return (value - min) / (max - min);
}

function logTransform(value: number): number {
  return Math.log1p(Math.max(0, value));
}

function quantileT(value: number, sorted: readonly number[]): number {
  if (sorted.length === 0) {
    return 0.5;
  }
  if (sorted.length === 1) {
    return 0.5;
  }
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    const candidate = sorted[mid];
    if (candidate !== undefined && candidate < value) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  return low / (sorted.length - 1);
}

export function scaleNumber(
  value: number,
  values: readonly number[],
  kind: GraphViewSizeScale,
  minOut: number,
  maxOut: number,
): number {
  if (values.length === 0) {
    return interpolate(0.5, minOut, maxOut);
  }

  switch (kind) {
    case 'linear': {
      let min = values[0] ?? 0;
      let max = min;
      for (const item of values) {
        if (item < min) min = item;
        if (item > max) max = item;
      }
      return interpolate(linearT(value, min, max), minOut, maxOut);
    }
    case 'log': {
      const transformed = values.map(logTransform);
      let min = transformed[0] ?? 0;
      let max = min;
      for (const item of transformed) {
        if (item < min) min = item;
        if (item > max) max = item;
      }
      return interpolate(
        linearT(logTransform(value), min, max),
        minOut,
        maxOut,
      );
    }
    case 'quantile': {
      const sorted = [...values].sort((left, right) => left - right);
      return interpolate(quantileT(value, sorted), minOut, maxOut);
    }
    default: {
      const _exhaustive: never = kind;
      throw new Error(`Unhandled size scale: ${String(_exhaustive)}`);
    }
  }
}

export function scaleById(
  entries: ReadonlyArray<readonly [string, number]>,
  kind: GraphViewSizeScale,
  minOut: number,
  maxOut: number,
): { readonly [id: string]: number } {
  const values = entries.map(([, value]) => value);
  const mapped: { [id: string]: number } = {};
  for (const [id, value] of entries) {
    mapped[id] = scaleNumber(value, values, kind, minOut, maxOut);
  }
  return mapped;
}
