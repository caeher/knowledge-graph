import type { SourceTextRange } from '@knowledge-graph/contracts';

/** Índice normalizado del primer carácter que proviene de `originalIndex` o anterior. */
export function originalToNormalizedStart(
  originalIndex: number,
  originalIndices: readonly number[],
): number {
  let low = 0;
  let high = originalIndices.length - 1;
  let result = 0;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const value = originalIndices[mid]!;
    if (value <= originalIndex) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return result;
}

/** Fin normalizado exclusivo correspondiente a un fin exclusivo en el original. */
export function originalToNormalizedEnd(
  originalEnd: number,
  originalIndices: readonly number[],
  normalizedLength: number,
): number {
  if (originalEnd <= 0) {
    return 0;
  }
  for (let index = originalIndices.length - 1; index >= 0; index -= 1) {
    if (originalIndices[index]! < originalEnd) {
      return Math.min(normalizedLength, index + 1);
    }
  }
  return 0;
}

export function mapNormalizedRangeToOriginal(
  normalizedStart: number,
  normalizedEnd: number,
  originalIndices: readonly number[],
  originalLength: number,
): SourceTextRange {
  const start = originalIndices[normalizedStart] ?? 0;
  let end = originalLength;
  if (normalizedEnd < originalIndices.length) {
    end = originalIndices[normalizedEnd] ?? originalLength;
  }
  if (end < start) {
    end = start;
  }
  return { start, end };
}

export function sliceOriginalByNormalizedRange(
  source: string,
  normalizedStart: number,
  normalizedEnd: number,
  originalIndices: readonly number[],
): string {
  const { start, end } = mapNormalizedRangeToOriginal(
    normalizedStart,
    normalizedEnd,
    originalIndices,
    source.length,
  );
  return source.slice(start, end);
}
