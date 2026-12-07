import {
  type VectorDistanceMetric,
  vectorSimilarityScore,
} from '@knowledge-graph/contracts';

export function scoreStoredVector(
  metric: VectorDistanceMetric,
  query: readonly number[],
  stored: Float32Array,
): number {
  return vectorSimilarityScore(metric, query, [...stored]);
}
