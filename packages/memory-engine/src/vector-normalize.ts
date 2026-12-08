import type { EmbeddingNormalization } from '@caeher/knowledge-graph-contracts';

/**
 * Normaliza un vector de entrada y escribe el resultado en `target`.
 * Devuelve `true` si se escribió en `target`; `false` si se reutilizó el buffer de origen sin cambios.
 */
export function writeNormalizedVector(
  normalization: EmbeddingNormalization,
  source: readonly number[],
  target: Float32Array,
  targetOffset = 0,
): void {
  switch (normalization) {
    case 'none': {
      for (let index = 0; index < source.length; index += 1) {
        target[targetOffset + index] = source[index]!;
      }
      return;
    }
    case 'l2':
    case 'unit': {
      let norm = 0;
      for (const value of source) {
        norm += value * value;
      }
      norm = Math.sqrt(norm);
      if (norm === 0) {
        for (let index = 0; index < source.length; index += 1) {
          target[targetOffset + index] = source[index]!;
        }
        return;
      }
      for (let index = 0; index < source.length; index += 1) {
        target[targetOffset + index] = source[index]! / norm;
      }
      return;
    }
    default: {
      const _exhaustive: never = normalization;
      return _exhaustive;
    }
  }
}

export function normalizeToNumberArray(
  normalization: EmbeddingNormalization,
  vector: readonly number[],
): number[] {
  const output = new Float32Array(vector.length);
  writeNormalizedVector(normalization, vector, output, 0);
  return [...output];
}
