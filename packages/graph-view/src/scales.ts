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

function extent(values: readonly number[]): readonly [number, number] {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const value of values) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  return [min, max];
}

/** Posición de cada valor entre los distintos; los empates comparten tamaño. */
function quantileRanks(values: readonly number[]): (value: number) => number {
  const distinct = [...new Set(values)].sort((left, right) => left - right);
  return (value) => {
    let low = 0;
    let high = distinct.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (distinct[mid]! < value) {
        low = mid + 1;
      } else {
        high = mid;
      }
    }
    return distinct.length <= 1 ? 0.5 : low / (distinct.length - 1);
  };
}

/** Prepara la escala una sola vez para aplicarla a muchos valores. */
export function createScale(
  values: readonly number[],
  kind: GraphViewSizeScale,
  minOut: number,
  maxOut: number,
): (value: number) => number {
  if (values.length === 0) {
    return () => interpolate(0.5, minOut, maxOut);
  }
  switch (kind) {
    case 'linear': {
      const [min, max] = extent(values);
      return (value) => interpolate(linearT(value, min, max), minOut, maxOut);
    }
    case 'log': {
      const [min, max] = extent(values.map(logTransform));
      return (value) =>
        interpolate(linearT(logTransform(value), min, max), minOut, maxOut);
    }
    case 'quantile': {
      const rank = quantileRanks(values);
      return (value) => interpolate(rank(value), minOut, maxOut);
    }
    default: {
      const _exhaustive: never = kind;
      throw new Error(`Unhandled size scale: ${String(_exhaustive)}`);
    }
  }
}

export function scaleNumber(
  value: number,
  values: readonly number[],
  kind: GraphViewSizeScale,
  minOut: number,
  maxOut: number,
): number {
  return createScale(values, kind, minOut, maxOut)(value);
}

export function scaleById(
  entries: ReadonlyArray<readonly [string, number]>,
  kind: GraphViewSizeScale,
  minOut: number,
  maxOut: number,
): { readonly [id: string]: number } {
  const scale = createScale(
    entries.map(([, value]) => value),
    kind,
    minOut,
    maxOut,
  );
  return Object.fromEntries(entries.map(([id, value]) => [id, scale(value)]));
}
