import { cosineSimilarity } from '@caeher/knowledge-graph-contracts';
import { normalizeCanonicalKey } from '@caeher/knowledge-graph-graph-model';

import { compareCharacterNgramJaccard } from './character-ngram-jaccard.js';
import type { EntityAliasRegistry } from './entity-alias-registry.js';
import type {
  UniqueEntityResolutionEntity,
  UniqueEntityResolutionMention,
} from './entity-resolution-blocking.js';
import type {
  EntityResolutionScoredPair,
  EntityResolutionSignalWeights,
} from './entity-resolution-types.js';
import { compareJaroWinkler } from './jaro-winkler.js';
import type { SemanticEntityResolutionGuardOptions } from './semantic-entity-resolution-guards.js';

export interface EntityResolutionScoringOptions {
  readonly registry: EntityAliasRegistry;
  /** Claves de {@link buildNeverMergeKey}. */
  readonly neverMerge: ReadonlySet<string>;
  readonly shortAcronymMaxLength: number;
  readonly characterNgramSize: number;
}

export interface EntityResolutionSemanticScoringOptions extends EntityResolutionScoringOptions {
  readonly weights: EntityResolutionSignalWeights;
  readonly guards: SemanticEntityResolutionGuardOptions;
}

export function buildNeverMergeKey(left: string, right: string): string {
  return [left, right].map(normalizeCanonicalKey).sort().join('\0');
}

/** Python 2 y Python 3: solo cambia el número, así que son cosas distintas. */
const differOnlyInNumbers = (left: string, right: string) =>
  left !== right && left.replace(/\d+/g, '0') === right.replace(/\d+/g, '0');

const numbersIn = (text: string) => (text.match(/\d+/g) ?? []).join();

/** Nombres cuyo parecido escrito no indica que sean lo mismo. */
function isFuzzyUnreliable(
  left: string,
  right: string,
  shortAcronymMaxLength: number,
): boolean {
  const [shorter, longer] =
    left.length <= right.length ? [left, right] : [right, left];
  return (
    shorter.length <= shortAcronymMaxLength ||
    // Java y JavaScript
    longer.startsWith(shorter) ||
    // Vue 3 y Vuex 4
    numbersIn(left) !== numbersIn(right)
  );
}

/** Puntúa por alias declarados, coincidencia exacta normalizada o similitud difusa. */
export function scoreEntityResolutionPair(
  left: UniqueEntityResolutionEntity,
  right: UniqueEntityResolutionEntity,
  options: EntityResolutionScoringOptions,
): EntityResolutionScoredPair {
  const none: EntityResolutionScoredPair = {
    left: { surface: left.surface, type: left.type },
    right: { surface: right.surface, type: right.type },
    score: 0,
    exactMatch: false,
    aliasMatch: false,
    fuzzyScore: 0,
    fuzzyBlocked: false,
    neverMerge: false,
    semanticScore: 0,
    semanticReview: false,
    semanticAloneBlocked: false,
    homonymBlocked: false,
  };
  const exactMatch = left.normalized === right.normalized;
  const sameCanonical = options.registry.sameCanonical(
    left.type,
    left.surface,
    right.surface,
  );
  if (
    left.type !== right.type ||
    sameCanonical === false ||
    (sameCanonical === undefined &&
      differOnlyInNumbers(left.normalized, right.normalized)) ||
    (!exactMatch &&
      options.neverMerge.has(
        buildNeverMergeKey(left.normalized, right.normalized),
      ))
  ) {
    return { ...none, neverMerge: true, fuzzyBlocked: true };
  }
  if (sameCanonical === true) {
    return { ...none, score: 1, aliasMatch: true, exactMatch };
  }
  if (exactMatch) {
    return { ...none, score: 1, exactMatch, fuzzyScore: 1 };
  }
  if (
    isFuzzyUnreliable(
      left.normalized,
      right.normalized,
      options.shortAcronymMaxLength,
    )
  ) {
    return { ...none, fuzzyBlocked: true };
  }
  const fuzzyScore = Math.max(
    compareJaroWinkler(left.normalized, right.normalized),
    compareCharacterNgramJaccard(
      left.normalized,
      right.normalized,
      options.characterNgramSize,
    ),
  );
  return { ...none, score: fuzzyScore, fuzzyScore };
}

/** Convierte el coseno ([-1, 1]) en una puntuación en [0, 1]. */
export function normalizeCosineSemanticScore(cosine: number): number {
  return (Math.max(-1, Math.min(1, cosine)) + 1) / 2;
}

/**
 * Añade el contexto a la puntuación escrita. La semántica separa homónimos y puede pedir
 * revisión, pero no basta para fusionar nombres que no se parecen.
 */
export function scoreEntityResolutionSemanticPair(
  left: UniqueEntityResolutionMention,
  right: UniqueEntityResolutionMention,
  vectors: {
    readonly left: readonly number[];
    readonly right: readonly number[];
  },
  options: EntityResolutionSemanticScoringOptions,
): EntityResolutionScoredPair {
  const { guards, weights } = options;
  const semanticScore = normalizeCosineSemanticScore(
    cosineSimilarity(vectors.left, vectors.right),
  );
  const base: EntityResolutionScoredPair = {
    ...scoreEntityResolutionPair(left, right, options),
    semanticScore,
  };
  if (base.neverMerge || base.aliasMatch) {
    return base;
  }

  if (base.exactMatch) {
    // Sin contexto no hay indicios de que el mismo nombre designe cosas distintas.
    if (left.context.trim() === '' || right.context.trim() === '') {
      return base;
    }
    const homonymBlocked = semanticScore < guards.homonymSemanticMin;
    const { exact, fuzzy, semantic } = weights;
    return {
      ...base,
      score: homonymBlocked
        ? 0
        : (exact + fuzzy + semantic * semanticScore) /
          (exact + fuzzy + semantic),
      homonymBlocked,
      semanticReview:
        !homonymBlocked && semanticScore < guards.sameSurfaceMergeMin,
    };
  }

  // La señal exacta no se aplica a nombres distintos: no debe restar.
  const total = weights.fuzzy + weights.semantic;
  return {
    ...base,
    score:
      total === 0
        ? base.fuzzyScore
        : (weights.fuzzy * base.fuzzyScore + weights.semantic * semanticScore) /
          total,
    semanticAloneBlocked: base.fuzzyScore < guards.distinctSurfaceFuzzyFloor,
    semanticReview: semanticScore >= guards.semanticReviewMin,
  };
}
