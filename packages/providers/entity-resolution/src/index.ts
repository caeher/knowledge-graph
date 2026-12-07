export type { EntityResolutionProvider } from './entity-resolution-provider.js';
export type {
  EntityResolutionCluster,
  EntityResolutionDecision,
  EntityResolutionDictionaryEntry,
  EntityResolutionEntity,
  EntityResolutionPairDecision,
  EntityResolutionPairRef,
  EntityResolutionResult,
  EntityResolutionScoredPair,
  EntityResolutionScoreRange,
  EntityResolutionThresholds,
  EntityResolutionTypeThresholds,
} from './entity-resolution-types.js';
export { ENTITY_RESOLUTION_SCORE_RANGE } from './entity-resolution-types.js';
export { compareJaroWinkler } from './jaro-winkler.js';
export { compareCharacterNgramJaccard } from './character-ngram-jaccard.js';
export { EntityAliasRegistry } from './entity-alias-registry.js';
export {
  EntityResolutionThresholdResolver,
  type EntityResolutionThresholdResolverOptions,
} from './entity-resolution-thresholds.js';
export {
  buildNeverMergeKey,
  isFuzzyMergeBlocked,
  type FuzzyMergeGuardOptions,
} from './fuzzy-merge-guards.js';
export {
  dedupeEntities,
  blockingBucketKey,
  groupEntitiesByBlockingBucket,
} from './entity-resolution-blocking.js';
export { scoreEntityResolutionPair } from './score-entity-resolution-pair.js';
export {
  createEntityResolutionProvider,
  type CreateEntityResolutionProviderOptions,
} from './create-entity-resolution-provider.js';
