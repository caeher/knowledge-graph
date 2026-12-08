import type { EntityExtractionType } from '@caeher/knowledge-graph-contracts';

import type { EntityResolutionThresholds } from './entity-resolution-types.js';

const DEFAULT_THRESHOLDS: EntityResolutionThresholds = {
  merge: 0.92,
  review: 0.82,
};

const DEFAULT_BY_TYPE: Partial<
  Record<EntityExtractionType, EntityResolutionThresholds>
> = {
  technology: { merge: 0.9, review: 0.8 },
  concept: { merge: 0.9, review: 0.8 },
  organization: { merge: 0.93, review: 0.85 },
  person: { merge: 0.94, review: 0.86 },
  location: { merge: 0.93, review: 0.85 },
};

export interface EntityResolutionThresholdResolverOptions {
  readonly defaultThresholds?: EntityResolutionThresholds | undefined;
  readonly perType?: Partial<
    Record<EntityExtractionType, EntityResolutionThresholds>
  >;
}

/**
 * Resuelve umbrales por tipo con fallback global predecible.
 */
export class EntityResolutionThresholdResolver {
  private readonly defaultThresholds: EntityResolutionThresholds;
  private readonly perType: Partial<
    Record<EntityExtractionType, EntityResolutionThresholds>
  >;

  constructor(options: EntityResolutionThresholdResolverOptions = {}) {
    this.defaultThresholds = options.defaultThresholds ?? DEFAULT_THRESHOLDS;
    this.perType = { ...DEFAULT_BY_TYPE, ...options.perType };
  }

  thresholdsFor(type: EntityExtractionType): EntityResolutionThresholds {
    return this.perType[type] ?? this.defaultThresholds;
  }
}
