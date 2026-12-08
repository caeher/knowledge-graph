import type { Provider } from '@caeher/knowledge-graph-contracts';

import type {
  EntityResolutionDecision,
  EntityResolutionEntity,
  EntityResolutionPairRef,
  EntityResolutionResult,
  EntityResolutionScoredPair,
  EntityResolutionScoreRange,
} from './entity-resolution-types.js';

/**
 * Contrato para generar candidatos, puntuar pares y decidir fusiones de entidades.
 */
export interface EntityResolutionProvider extends Provider<'entity-resolution'> {
  readonly scoreRange: EntityResolutionScoreRange;

  generateCandidatePairs(
    entities: readonly EntityResolutionEntity[],
  ): readonly EntityResolutionPairRef[];

  scorePair(
    left: EntityResolutionEntity,
    right: EntityResolutionEntity,
  ): EntityResolutionScoredPair;

  decide(scored: EntityResolutionScoredPair): EntityResolutionDecision;

  resolve(entities: readonly EntityResolutionEntity[]): EntityResolutionResult;
}
