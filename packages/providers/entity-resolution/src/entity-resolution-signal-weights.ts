import type { EntityResolutionSignalWeights } from './entity-resolution-types.js';

export const DEFAULT_ENTITY_RESOLUTION_SIGNAL_WEIGHTS: EntityResolutionSignalWeights =
  {
    exact: 0.4,
    fuzzy: 0.35,
    semantic: 0.25,
  };

export function resolveEntityResolutionSignalWeights(
  partial: Partial<EntityResolutionSignalWeights> | undefined,
): EntityResolutionSignalWeights {
  const merged = {
    exact: partial?.exact ?? DEFAULT_ENTITY_RESOLUTION_SIGNAL_WEIGHTS.exact,
    fuzzy: partial?.fuzzy ?? DEFAULT_ENTITY_RESOLUTION_SIGNAL_WEIGHTS.fuzzy,
    semantic:
      partial?.semantic ?? DEFAULT_ENTITY_RESOLUTION_SIGNAL_WEIGHTS.semantic,
  };
  const total = merged.exact + merged.fuzzy + merged.semantic;
  if (total <= 0) {
    return DEFAULT_ENTITY_RESOLUTION_SIGNAL_WEIGHTS;
  }
  return merged;
}

export function combineWeightedEntityResolutionScore(input: {
  readonly exactMatch: boolean;
  readonly aliasMatch: boolean;
  readonly fuzzyScore: number;
  readonly semanticScore: number;
  readonly semanticAloneBlocked: boolean;
  readonly weights: EntityResolutionSignalWeights;
}): number {
  if (input.aliasMatch || input.exactMatch) {
    return 1;
  }
  const exactComponent = input.exactMatch ? 1 : 0;
  const fuzzyComponent = input.fuzzyScore;
  const semanticComponent = input.semanticAloneBlocked
    ? 0
    : input.semanticScore;
  const weightTotal =
    input.weights.exact + input.weights.fuzzy + input.weights.semantic;
  const weighted =
    exactComponent * input.weights.exact +
    fuzzyComponent * input.weights.fuzzy +
    semanticComponent * input.weights.semantic;
  return Math.max(0, Math.min(1, weighted / weightTotal));
}
