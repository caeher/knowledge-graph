import { normalizeCanonicalKey } from '@knowledge-graph/graph-model';

import type { EntityAliasRegistry } from './entity-alias-registry.js';
import { compareCharacterNgramJaccard } from './character-ngram-jaccard.js';
import {
  type UniqueEntityResolutionEntity,
  typesCompatible,
} from './entity-resolution-blocking.js';
import type { EntityResolutionScoredPair } from './entity-resolution-types.js';
import {
  type FuzzyMergeGuardOptions,
  isFuzzyMergeBlocked,
} from './fuzzy-merge-guards.js';
import { compareJaroWinkler } from './jaro-winkler.js';

export interface ScoreEntityResolutionPairInput {
  readonly left: UniqueEntityResolutionEntity;
  readonly right: UniqueEntityResolutionEntity;
  readonly registry: EntityAliasRegistry;
  readonly neverMerge: ReadonlySet<string>;
  readonly fuzzyGuard: FuzzyMergeGuardOptions;
  readonly characterNgramSize: number;
  /** Evita fusionar por superficie normalizada (homónimos con contexto distinto). */
  readonly suppressExactMatch?: boolean | undefined;
}

function toScoredPair(
  left: UniqueEntityResolutionEntity,
  right: UniqueEntityResolutionEntity,
  partial: Omit<EntityResolutionScoredPair, 'left' | 'right'>,
): EntityResolutionScoredPair {
  return {
    left: { surface: left.surface, type: left.type },
    right: { surface: right.surface, type: right.type },
    ...partial,
  };
}

/**
 * Puntúa un par con coincidencia exacta normalizada, alias declarados o similitud difusa.
 */
export function scoreEntityResolutionPair(
  input: ScoreEntityResolutionPairInput,
): EntityResolutionScoredPair {
  const { left, right, registry, neverMerge, fuzzyGuard, characterNgramSize } =
    input;

  if (!typesCompatible(left.type, right.type)) {
    return toScoredPair(left, right, {
      score: 0,
      exactMatch: false,
      aliasMatch: false,
      fuzzyScore: 0,
      fuzzyBlocked: true,
      semanticScore: 0,
      semanticAloneBlocked: false,
      homonymBlocked: false,
    });
  }

  const aliasMatch = registry.sameCanonical(
    left.type,
    left.surface,
    right.surface,
  );
  if (aliasMatch) {
    return toScoredPair(left, right, {
      score: 1,
      exactMatch: false,
      aliasMatch: true,
      fuzzyScore: 0,
      fuzzyBlocked: false,
      semanticScore: 0,
      semanticAloneBlocked: false,
      homonymBlocked: false,
    });
  }

  if (
    input.suppressExactMatch !== true &&
    left.normalized === right.normalized
  ) {
    return toScoredPair(left, right, {
      score: 1,
      exactMatch: true,
      aliasMatch: false,
      fuzzyScore: 1,
      fuzzyBlocked: false,
      semanticScore: 0,
      semanticAloneBlocked: false,
      homonymBlocked: false,
    });
  }

  const fuzzyBlocked = isFuzzyMergeBlocked({
    type: left.type,
    leftSurface: left.surface,
    rightSurface: right.surface,
    normalizedLeft: left.normalized,
    normalizedRight: right.normalized,
    registry,
    neverMerge,
    options: fuzzyGuard,
  });

  if (fuzzyBlocked) {
    return toScoredPair(left, right, {
      score: 0,
      exactMatch: false,
      aliasMatch: false,
      fuzzyScore: 0,
      fuzzyBlocked: true,
      semanticScore: 0,
      semanticAloneBlocked: false,
      homonymBlocked: false,
    });
  }

  const jaro = compareJaroWinkler(left.normalized, right.normalized);
  const ngram = compareCharacterNgramJaccard(
    left.normalized,
    right.normalized,
    characterNgramSize,
  );
  const fuzzyScore = Math.max(jaro, ngram);

  return toScoredPair(left, right, {
    score: fuzzyScore,
    exactMatch: false,
    aliasMatch: false,
    fuzzyScore,
    fuzzyBlocked: false,
    semanticScore: 0,
    semanticAloneBlocked: false,
    homonymBlocked: false,
  });
}

export function uniqueEntityFromSurface(entity: {
  readonly surface: string;
  readonly type: UniqueEntityResolutionEntity['type'];
}): UniqueEntityResolutionEntity {
  const normalized = normalizeCanonicalKey(entity.surface);
  return {
    surface: entity.surface,
    type: entity.type,
    normalized,
    stableKey: `${entity.type}\0${normalized}`,
  };
}
