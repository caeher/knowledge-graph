import type { EntityExtractionType } from '@caeher/knowledge-graph-contracts';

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

/**
 * Mención con contexto textual para desambiguar homónimos en resolución semántica.
 */
export interface EntityResolutionMention extends EntityResolutionEntity {
  readonly mentionId: string;
  /** Fragmento de texto que rodea o describe la mención. */
  readonly context: string;
}

/** Pesos relativos al combinar señales exactas, difusas y semánticas (se normalizan). */
export interface EntityResolutionSignalWeights {
  readonly exact: number;
  readonly fuzzy: number;
  readonly semantic: number;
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
  /** Tipos incompatibles, canónicos o versiones distintos, o par excluido: ninguna señal lo fusiona. */
  readonly neverMerge: boolean;
  /** Similitud semántica contextual en [0, 1] (0 si no aplica). */
  readonly semanticScore: number;
  /** El contexto aconseja que decida una persona o un LLM. */
  readonly semanticReview: boolean;
  /** La semántica no puede fusionar por sí sola (superficies distintas). */
  readonly semanticAloneBlocked: boolean;
  /** Homónimo: misma superficie pero contexto semántico incompatible. */
  readonly homonymBlocked: boolean;
}

export interface EntityResolutionPairDecision {
  readonly scored: EntityResolutionScoredPair;
  readonly decision: EntityResolutionDecision;
}

export interface EntityResolutionCluster {
  readonly canonical: string;
  readonly type: EntityExtractionType;
  readonly surfaces: readonly string[];
  /** Menciones agrupadas; solo al resolver menciones. */
  readonly mentionIds?: readonly string[] | undefined;
  /** Alias declarados en el diccionario y formas encontradas. */
  readonly aliases: readonly string[];
}

export interface EntityResolutionResult {
  readonly clusters: readonly EntityResolutionCluster[];
  /** Pares dudosos, como máximo uno entre cada dos clusters. */
  readonly pendingReview: readonly EntityResolutionPairDecision[];
}

export const ENTITY_RESOLUTION_SCORE_RANGE = {
  min: 0,
  max: 1,
} as const;

export type EntityResolutionScoreRange = typeof ENTITY_RESOLUTION_SCORE_RANGE;
