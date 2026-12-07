import type {
  EntityResolutionDecision,
  EntityResolutionMention,
} from './entity-resolution-types.js';

export interface EntityResolutionEvaluationPair {
  readonly label: string;
  readonly left: EntityResolutionMention;
  readonly right: EntityResolutionMention;
  readonly expected: EntityResolutionDecision;
}

export interface EntityResolutionEvaluationMetrics {
  readonly pairCount: number;
  /** Decisiones correctas / total de pares. */
  readonly accuracy: number;
  /** Fusiones correctas / fusiones propuestas. */
  readonly precision: number;
  /** Pares merge esperados que se fusionaron / merge esperados. */
  readonly coverage: number;
  readonly mergeExpected: number;
  readonly mergePredicted: number;
  readonly correct: number;
}

export function measureEntityResolutionEvaluation(input: {
  readonly pairs: readonly EntityResolutionEvaluationPair[];
  readonly predict: (
    pair: EntityResolutionEvaluationPair,
  ) => EntityResolutionDecision;
}): EntityResolutionEvaluationMetrics {
  let correct = 0;
  let mergeExpected = 0;
  let mergePredicted = 0;
  let mergeHits = 0;

  for (const pair of input.pairs) {
    const predicted = input.predict(pair);
    if (predicted === pair.expected) {
      correct += 1;
    }
    if (pair.expected === 'merge') {
      mergeExpected += 1;
      if (predicted === 'merge') {
        mergeHits += 1;
      }
    }
    if (predicted === 'merge') {
      mergePredicted += 1;
    }
  }

  const pairCount = input.pairs.length;
  const accuracy = pairCount === 0 ? 1 : correct / pairCount;
  const precision = mergePredicted === 0 ? 1 : mergeHits / mergePredicted;
  const coverage = mergeExpected === 0 ? 1 : mergeHits / mergeExpected;

  return {
    pairCount,
    accuracy,
    precision,
    coverage,
    mergeExpected,
    mergePredicted,
    correct,
  };
}
