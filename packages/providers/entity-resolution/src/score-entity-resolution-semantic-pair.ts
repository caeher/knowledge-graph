import { cosineSimilarity } from '@knowledge-graph/contracts';

import type { UniqueEntityResolutionMention } from './entity-resolution-mention-blocking.js';
import {
  combineWeightedEntityResolutionScore,
  resolveEntityResolutionSignalWeights,
} from './entity-resolution-signal-weights.js';
import type { EntityResolutionSignalWeights } from './entity-resolution-types.js';
import type { EntityResolutionScoredPair } from './entity-resolution-types.js';
import {
  isHomonymSemanticBlocked,
  isSemanticAloneBlocked,
  normalizeCosineSemanticScore,
  resolveSemanticEntityResolutionGuards,
  type SemanticEntityResolutionGuardOptions,
} from './semantic-entity-resolution-guards.js';
import {
  scoreEntityResolutionPair,
  type ScoreEntityResolutionPairInput,
} from './score-entity-resolution-pair.js';

export interface ScoreEntityResolutionSemanticPairInput extends ScoreEntityResolutionPairInput {
  readonly left: UniqueEntityResolutionMention;
  readonly right: UniqueEntityResolutionMention;
  readonly leftVector: readonly number[];
  readonly rightVector: readonly number[];
  readonly signalWeights?: Partial<EntityResolutionSignalWeights> | undefined;
  readonly semanticGuards?:
    Partial<SemanticEntityResolutionGuardOptions> | undefined;
}

function withCombinedScore(
  base: EntityResolutionScoredPair,
  input: {
    readonly semanticScore: number;
    readonly homonymBlocked: boolean;
    readonly semanticAloneBlocked: boolean;
    readonly weights: EntityResolutionSignalWeights;
    readonly exactSurfaceMatch: boolean;
  },
): EntityResolutionScoredPair {
  if (base.aliasMatch) {
    return {
      ...base,
      semanticScore: input.semanticScore,
      semanticAloneBlocked: input.semanticAloneBlocked,
      homonymBlocked: false,
    };
  }

  if (input.homonymBlocked) {
    return {
      ...base,
      score: 0,
      exactMatch: false,
      fuzzyScore: 0,
      fuzzyBlocked: true,
      semanticScore: input.semanticScore,
      homonymBlocked: true,
      semanticAloneBlocked: input.semanticAloneBlocked,
    };
  }

  const exactMatch =
    input.exactSurfaceMatch && !input.homonymBlocked && base.score > 0;

  const combined = combineWeightedEntityResolutionScore({
    exactMatch,
    aliasMatch: base.aliasMatch,
    fuzzyScore: base.fuzzyScore,
    semanticScore: input.semanticScore,
    semanticAloneBlocked: input.semanticAloneBlocked,
    weights: input.weights,
  });

  return {
    ...base,
    exactMatch,
    score: combined,
    semanticScore: input.semanticScore,
    homonymBlocked: false,
    semanticAloneBlocked: input.semanticAloneBlocked,
  };
}

/**
 * Puntúa un par incorporando similitud semántica contextual y combinación ponderada.
 */
export function scoreEntityResolutionSemanticPair(
  input: ScoreEntityResolutionSemanticPairInput,
): EntityResolutionScoredPair {
  const weights = resolveEntityResolutionSignalWeights(input.signalWeights);
  const guards = resolveSemanticEntityResolutionGuards(input.semanticGuards);

  const rawCosine = cosineSimilarity(input.leftVector, input.rightVector);
  const semanticScore = normalizeCosineSemanticScore(rawCosine);

  const homonymBlocked = isHomonymSemanticBlocked({
    leftSurface: input.left.surface,
    rightSurface: input.right.surface,
    normalizedLeft: input.left.normalized,
    normalizedRight: input.right.normalized,
    semanticScore,
    guards,
  });

  const exactSurfaceMatch =
    input.left.normalized === input.right.normalized && !homonymBlocked;

  const base = scoreEntityResolutionPair({
    left: input.left,
    right: input.right,
    registry: input.registry,
    neverMerge: input.neverMerge,
    fuzzyGuard: input.fuzzyGuard,
    characterNgramSize: input.characterNgramSize,
    suppressExactMatch: homonymBlocked,
  });

  const semanticAloneBlocked = isSemanticAloneBlocked({
    normalizedLeft: input.left.normalized,
    normalizedRight: input.right.normalized,
    aliasMatch: base.aliasMatch,
    fuzzyScore: base.fuzzyScore,
    guards,
  });

  return withCombinedScore(base, {
    semanticScore,
    homonymBlocked,
    semanticAloneBlocked,
    weights,
    exactSurfaceMatch,
  });
}
