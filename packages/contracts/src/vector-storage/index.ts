export {
  collectVectorFilterLeafOperators,
  isVectorFilterScalar,
  matchesVectorStorageFilter,
  readVectorMetadataField,
  type VectorFilter,
  type VectorFilterLeafOperator,
  type VectorFilterScalar,
  type VectorMetadataFieldRef,
} from './vector-storage-filter.js';
export type { VectorStorageProvider } from './vector-storage-provider.js';
export {
  assertVectorCollectionSpacesCompatible,
  vectorCollectionSpacesCompatible,
} from './vector-storage-collection.js';
export {
  cosineSimilarity,
  dotProduct,
  euclideanDistance,
  normalizeVector,
  squaredEuclideanDistance,
  vectorSimilarityScore,
} from './vector-storage-scoring.js';
export { assertVectorDimensions } from './vector-storage-validation.js';
export {
  assertVectorStorageFilterSupported,
  assertVectorStorageMetricSupported,
  assertVectorStoragePostFilterCapability,
  assertVectorStoragePreFilterCapability,
  assertVectorStorageStrongConsistencyCapability,
  requireVectorStorageLimits,
  throwVectorStorageUnsupportedCapability,
} from './vector-storage-guards.js';
export type {
  VectorCollectionSpec,
  VectorCollectionVectorSpace,
  VectorCountQuery,
  VectorDistanceMetric,
  VectorListQuery,
  VectorMatch,
  VectorQuery,
  VectorRecord,
  VectorStorageConsistencyLevel,
  VectorStorageLimits,
  VectorStoragePage,
  VectorStoredRecord,
} from './vector-storage-types.js';
