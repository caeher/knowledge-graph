export interface SemanticEntityResolutionGuardOptions {
  /**
   * Misma superficie normalizada: similitud semántica mínima para tratarlas como
   * equivalentes (por debajo se consideran homónimos).
   */
  readonly homonymSemanticMin: number;
  /**
   * Superficies distintas: similitud difusa mínima para que la semántica contribuya.
   */
  readonly distinctSurfaceFuzzyFloor: number;
}

export const DEFAULT_SEMANTIC_ENTITY_RESOLUTION_GUARDS: SemanticEntityResolutionGuardOptions =
  {
    homonymSemanticMin: 0.56,
    distinctSurfaceFuzzyFloor: 0.4,
  };

export function resolveSemanticEntityResolutionGuards(
  partial: Partial<SemanticEntityResolutionGuardOptions> | undefined,
): SemanticEntityResolutionGuardOptions {
  return {
    homonymSemanticMin:
      partial?.homonymSemanticMin ??
      DEFAULT_SEMANTIC_ENTITY_RESOLUTION_GUARDS.homonymSemanticMin,
    distinctSurfaceFuzzyFloor:
      partial?.distinctSurfaceFuzzyFloor ??
      DEFAULT_SEMANTIC_ENTITY_RESOLUTION_GUARDS.distinctSurfaceFuzzyFloor,
  };
}

/**
 * Convierte similitud coseno ([-1, 1]) en puntaje usable en [0, 1].
 */
export function normalizeCosineSemanticScore(cosine: number): number {
  const clamped = Math.max(-1, Math.min(1, cosine));
  return (clamped + 1) / 2;
}

export function isHomonymSemanticBlocked(input: {
  readonly leftSurface: string;
  readonly rightSurface: string;
  readonly normalizedLeft: string;
  readonly normalizedRight: string;
  readonly semanticScore: number;
  readonly guards: SemanticEntityResolutionGuardOptions;
}): boolean {
  if (input.normalizedLeft !== input.normalizedRight) {
    return false;
  }
  // Variantes ortográficas (p. ej. JavaScript/Javascript) no son homónimos.
  if (input.leftSurface !== input.rightSurface) {
    return false;
  }
  return input.semanticScore < input.guards.homonymSemanticMin;
}

export function isSemanticAloneBlocked(input: {
  readonly normalizedLeft: string;
  readonly normalizedRight: string;
  readonly aliasMatch: boolean;
  readonly fuzzyScore: number;
  readonly guards: SemanticEntityResolutionGuardOptions;
}): boolean {
  if (input.aliasMatch) {
    return false;
  }
  if (input.normalizedLeft === input.normalizedRight) {
    return false;
  }
  return input.fuzzyScore < input.guards.distinctSurfaceFuzzyFloor;
}
