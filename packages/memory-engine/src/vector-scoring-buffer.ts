import {
  type VectorDistanceMetric,
  vectorSimilarityScore,
} from '@caeher/knowledge-graph-contracts';

export function scoreStoredVector(
  metric: VectorDistanceMetric,
  query: readonly number[],
  stored: Float32Array,
): number {
  return vectorSimilarityScore(metric, query, [...stored]);
}
