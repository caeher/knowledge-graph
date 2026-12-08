import type { ProvenanceOrigin } from '@caeher/knowledge-graph-graph-model';

/** Estrategia para combinar confianzas de varias evidencias de la misma relación. */
export type ConfidenceAggregationStrategy = 'max' | 'mean' | 'sum-capped';

/** Modo para calcular el peso sin reutilizar directamente la confianza agregada. */
export type RelationshipWeightMode =
  'unique-evidence-count' | 'max-mention-weight' | 'sum-mention-weight-capped';

export interface RelationshipThresholdRule {
  readonly relationshipTypes?: readonly string[] | undefined;
  readonly origins?: readonly ProvenanceOrigin[] | undefined;
  readonly providers?: readonly string[] | undefined;
  readonly minConfidence?: number | undefined;
  readonly minWeight?: number | undefined;
  readonly minSimilarity?: number | undefined;
}

export interface RelationshipPruningConfig {
  /**
   * Máximo de relaciones incidentes conservadas por nodo (entrantes + salientes),
   * sin contar las protegidas (manual / explicit).
   */
  readonly maxPerNode?: number | undefined;
  /** Límites por tipo de relación (mismo criterio de incidentes por nodo). */
  readonly maxPerNodeByType?: Readonly<Record<string, number>> | undefined;
  /**
   * Si es true, al podar por capacidad se priorizan relaciones entre vecinos mutuos
   * (pares que se referencian en ambas direcciones con el mismo tipo).
   */
  readonly preferMutualNeighbors?: boolean | undefined;
}

export interface RelationshipEngineConfig {
  readonly confidenceAggregation?: ConfidenceAggregationStrategy | undefined;
  readonly weightMode?: RelationshipWeightMode | undefined;
  readonly defaultThresholds?: RelationshipThresholdRule | undefined;
  readonly thresholdRules?: readonly RelationshipThresholdRule[] | undefined;
  readonly pruning?: RelationshipPruningConfig | undefined;
  readonly maxWeight?: number | undefined;
  readonly maxAggregatedConfidence?: number | undefined;
}

export const DEFAULT_RELATIONSHIP_ENGINE_CONFIG: {
  readonly confidenceAggregation: ConfidenceAggregationStrategy;
  readonly weightMode: RelationshipWeightMode;
  readonly maxWeight: number;
  readonly maxAggregatedConfidence: number;
} = {
  confidenceAggregation: 'max',
  weightMode: 'unique-evidence-count',
  maxWeight: 1_000,
  maxAggregatedConfidence: 1,
};

export const RELATIONSHIP_VERIFICATION_METADATA_KEY =
  'relationshipVerificationStatus' as const;

/** Chunks comparados y modelo de cada evidencia semántica. */
export const RELATIONSHIP_EVIDENCE_METADATA_KEY =
  'relationshipEvidence' as const;

export const RELATIONSHIP_SIMILARITY_METADATA_KEY =
  'relationshipMaxSimilarity' as const;
