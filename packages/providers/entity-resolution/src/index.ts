export type { EntityResolutionProvider } from './entity-resolution-provider.js';
export type {
  EntityResolutionCluster,
  EntityResolutionDecision,
  EntityResolutionDictionaryEntry,
  EntityResolutionEntity,
  EntityResolutionMention,
  EntityResolutionPairDecision,
  EntityResolutionPairRef,
  EntityResolutionResult,
  EntityResolutionScoredPair,
  EntityResolutionScoreRange,
  EntityResolutionSignalWeights,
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
export {
  createSemanticEntityResolutionProvider,
  type CreateSemanticEntityResolutionProviderOptions,
  type SemanticEntityResolutionProvider,
} from './create-semantic-entity-resolution-provider.js';
export { buildEntityResolutionRepresentation } from './build-entity-resolution-representation.js';
export {
  DEFAULT_ENTITY_RESOLUTION_SIGNAL_WEIGHTS,
  resolveEntityResolutionSignalWeights,
  combineWeightedEntityResolutionScore,
} from './entity-resolution-signal-weights.js';
export {
  DEFAULT_SEMANTIC_ENTITY_RESOLUTION_GUARDS,
  resolveSemanticEntityResolutionGuards,
  normalizeCosineSemanticScore,
} from './semantic-entity-resolution-guards.js';
export { scoreEntityResolutionSemanticPair } from './score-entity-resolution-semantic-pair.js';
export {
  embedEntityResolutionMentions,
  generateVectorNeighborCandidatePairs,
} from './semantic-entity-resolution-vectors.js';
export {
  measureEntityResolutionEvaluation,
  type EntityResolutionEvaluationMetrics,
  type EntityResolutionEvaluationPair,
} from './entity-resolution-evaluation.js';
export { ENTITY_RESOLUTION_SEMANTIC_EVALUATION_PAIRS } from './entity-resolution-evaluation-data.js';
