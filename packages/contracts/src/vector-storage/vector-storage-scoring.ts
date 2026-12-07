import type { VectorDistanceMetric } from './vector-storage-types.js';

export function dotProduct(
  left: readonly number[],
  right: readonly number[],
): number {
  let sum = 0;
  for (let index = 0; index < left.length; index += 1) {
    sum += left[index]! * right[index]!;
  }
  return sum;
}

export function squaredEuclideanDistance(
  left: readonly number[],
  right: readonly number[],
): number {
  let sum = 0;
  for (let index = 0; index < left.length; index += 1) {
    const delta = left[index]! - right[index]!;
    sum += delta * delta;
  }
  return sum;
}

export function euclideanDistance(
  left: readonly number[],
  right: readonly number[],
): number {
  return Math.sqrt(squaredEuclideanDistance(left, right));
}

export function cosineSimilarity(
  left: readonly number[],
  right: readonly number[],
): number {
  const numerator = dotProduct(left, right);
  let leftNorm = 0;
  let rightNorm = 0;
  for (let index = 0; index < left.length; index += 1) {
    leftNorm += left[index]! * left[index]!;
    rightNorm += right[index]! * right[index]!;
  }
  const denominator = Math.sqrt(leftNorm) * Math.sqrt(rightNorm);
  if (denominator === 0) {
    return 0;
  }
  // El redondeo puede sacar el cociente del rango declarado.
  return Math.max(-1, Math.min(1, numerator / denominator));
}

/**
 * Puntaje portable donde un valor mayor siempre significa mayor similitud.
 * Coseno: [-1, 1]; producto punto sin transformar; euclidiana: 1 / (1 + d).
 */
export function vectorSimilarityScore(
  metric: VectorDistanceMetric,
  query: readonly number[],
  candidate: readonly number[],
): number {
  switch (metric) {
    case 'cosine':
      return cosineSimilarity(query, candidate);
    case 'dot':
      return dotProduct(query, candidate);
    case 'euclidean':
      return 1 / (1 + euclideanDistance(query, candidate));
    default: {
      const _exhaustive: never = metric;
      return _exhaustive;
    }
  }
}
