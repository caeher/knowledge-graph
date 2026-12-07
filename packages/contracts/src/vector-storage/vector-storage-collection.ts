import { KnowledgeGraphConfigurationError } from '../errors.js';
import type { VectorCollectionVectorSpace } from './vector-storage-types.js';

export function vectorCollectionSpacesCompatible(
  left: VectorCollectionVectorSpace,
  right: VectorCollectionVectorSpace,
): boolean {
  return (
    left.model === right.model &&
    left.dimensions === right.dimensions &&
    left.metric === right.metric &&
    left.normalization === right.normalization
  );
}

export function assertVectorCollectionSpacesCompatible(
  collectionName: string,
  existing: VectorCollectionVectorSpace,
  requested: VectorCollectionVectorSpace,
): void {
  if (vectorCollectionSpacesCompatible(existing, requested)) {
    return;
  }

  throw new KnowledgeGraphConfigurationError(
    `Vector collection "${collectionName}" already exists with a different vector space (${existing.model}, ${String(existing.dimensions)}d, ${existing.metric}, ${existing.normalization}) and cannot be reopened as (${requested.model}, ${String(requested.dimensions)}d, ${requested.metric}, ${requested.normalization}).`,
    {
      context: {
        collection: collectionName,
        existingModel: existing.model,
        existingDimensions: existing.dimensions,
        existingMetric: existing.metric,
        existingNormalization: existing.normalization,
        requestedModel: requested.model,
        requestedDimensions: requested.dimensions,
        requestedMetric: requested.metric,
        requestedNormalization: requested.normalization,
      },
    },
  );
}
