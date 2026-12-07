import type { EntityExtractionType } from '@knowledge-graph/contracts';

/** Parámetros que acotan puntuación y decisión automática para un tipo de entidad. */
export interface EntityResolutionThresholds {
  /** Puntuación mínima (inclusive) para fusionar sin revisión manual. */
  readonly merge: number;
  /** Puntuación mínima (inclusive) para marcar revisión cuando no alcanza `merge`. */
  readonly review: number;
}

export interface EntityResolutionTypeThresholds {
  readonly thresholds: EntityResolutionThresholds;
}

/** Entidad superficial a resolver dentro de un tipo declarado. */
export interface EntityResolutionEntity {
  readonly surface: string;
  readonly type: EntityExtractionType;
}

export type EntityResolutionDecision = 'merge' | 'review' | 'separate';

/** Entrada de diccionario de alias con forma canónica preferida. */
export interface EntityResolutionDictionaryEntry {
  readonly canonical: string;
  readonly type: EntityExtractionType;
  readonly aliases: readonly string[];
}

export interface EntityResolutionPairRef {
  readonly left: EntityResolutionEntity;
  readonly right: EntityResolutionEntity;
}

export interface EntityResolutionScoredPair {
  readonly left: EntityResolutionEntity;
  readonly right: EntityResolutionEntity;
  /** Puntuación final usada para decidir (0–1). */
  readonly score: number;
  readonly exactMatch: boolean;
  readonly aliasMatch: boolean;
  /** Componente difusa (0 si la fusión difusa estaba bloqueada). */
  readonly fuzzyScore: number;
  readonly fuzzyBlocked: boolean;
}

export interface EntityResolutionPairDecision {
  readonly scored: EntityResolutionScoredPair;
  readonly decision: EntityResolutionDecision;
}

export interface EntityResolutionCluster {
  readonly canonical: string;
  readonly type: EntityExtractionType;
  readonly surfaces: readonly string[];
  /** Alias declarados en diccionario que pertenecen al cluster. */
  readonly aliases: readonly string[];
}

export interface EntityResolutionResult {
  readonly clusters: readonly EntityResolutionCluster[];
  readonly pendingReview: readonly EntityResolutionPairDecision[];
}

export const ENTITY_RESOLUTION_SCORE_RANGE = {
  min: 0,
  max: 1,
} as const;

export type EntityResolutionScoreRange = typeof ENTITY_RESOLUTION_SCORE_RANGE;
