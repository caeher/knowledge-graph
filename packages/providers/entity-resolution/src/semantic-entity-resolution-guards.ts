import type { EntityResolutionSignalWeights } from './entity-resolution-types.js';

/**
 * Límites sobre la similitud semántica, `(coseno + 1) / 2`. La distribución de cosenos
 * cambia mucho entre modelos: conviene calibrarlos con ejemplos propios.
 */
export interface SemanticEntityResolutionGuardOptions {
  /** Mismo nombre: por debajo se consideran homónimos. */
  readonly homonymSemanticMin: number;
  /** Mismo nombre: por debajo, sin llegar a homónimos, se pide revisión. */
  readonly sameSurfaceMergeMin: number;
  /** Nombres distintos: similitud difusa mínima para que puedan fusionarse. */
  readonly distinctSurfaceFuzzyFloor: number;
  /** Nombres distintos: a partir de este valor se pide revisión aunque no se parezcan. */
  readonly semanticReviewMin: number;
}

export const DEFAULT_SEMANTIC_ENTITY_RESOLUTION_GUARDS: SemanticEntityResolutionGuardOptions =
  {
    homonymSemanticMin: 0.56,
    sameSurfaceMergeMin: 0.75,
    distinctSurfaceFuzzyFloor: 0.4,
    semanticReviewMin: 0.9,
  };

export const DEFAULT_ENTITY_RESOLUTION_SIGNAL_WEIGHTS: EntityResolutionSignalWeights =
  { exact: 0.4, fuzzy: 0.35, semantic: 0.25 };

/** Los valores `undefined` conservan el predeterminado. */
function withDefaults<T extends object>(
  defaults: T,
  partial: Partial<T> | undefined,
): T {
  const defined = Object.entries(partial ?? {}).filter(
    ([, value]) => value !== undefined,
  );
  return { ...defaults, ...Object.fromEntries(defined) };
}

export function resolveSemanticEntityResolutionGuards(
  partial: Partial<SemanticEntityResolutionGuardOptions> | undefined,
): SemanticEntityResolutionGuardOptions {
  return withDefaults(DEFAULT_SEMANTIC_ENTITY_RESOLUTION_GUARDS, partial);
}

export function resolveEntityResolutionSignalWeights(
  partial: Partial<EntityResolutionSignalWeights> | undefined,
): EntityResolutionSignalWeights {
  const weights = withDefaults(
    DEFAULT_ENTITY_RESOLUTION_SIGNAL_WEIGHTS,
    partial,
  );
  const values = [weights.exact, weights.fuzzy, weights.semantic];
  if (
    values.some((value) => !Number.isFinite(value) || value < 0) ||
    values.every((value) => value === 0)
  ) {
    throw new RangeError(
      'Signal weights must be non-negative and at least one must be positive.',
    );
  }
  return weights;
}
