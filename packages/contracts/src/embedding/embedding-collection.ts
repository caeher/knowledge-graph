import type { EmbeddingVectorSpace } from '../embedding-vector-space.js';
import type { VectorCollectionVectorSpace } from '../vector-storage/vector-storage-types.js';
import type { VectorDistanceMetric } from '../vector-storage/vector-storage-types.js';
function sanitizeCollectionSegment(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return 'unnamed';
  }
  return trimmed.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 96);
}

/**
 * Nombre estable de colección: una colección por espacio vectorial de embedding.
 */
export function deriveEmbeddingCollectionName(
  space: EmbeddingVectorSpace,
): string {
  const segment = [
    sanitizeCollectionSegment(space.model),
    String(space.dimensions),
    space.normalization,
  ].join('__');
  if (segment.length <= 120) {
    return `embed__${segment}`;
  }
  return `embed__${segment.slice(0, 120)}`;
}

export function deriveEmbeddingReindexStagingCollectionName(
  targetCollection: string,
  reindexId: string,
): string {
  const safeId = sanitizeCollectionSegment(reindexId);
  return `${targetCollection}__reindex__${safeId}`;
}

export function toVectorCollectionVectorSpace(
  space: EmbeddingVectorSpace,
  metric: VectorDistanceMetric = 'cosine',
): VectorCollectionVectorSpace {
  return {
    model: space.model,
    dimensions: space.dimensions,
    normalization: space.normalization,
    metric,
  };
}
