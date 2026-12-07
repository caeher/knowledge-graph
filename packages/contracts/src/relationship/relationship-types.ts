import type { ProvenanceOrigin } from '@knowledge-graph/graph-model';

import type { SourceTextRange } from '../parse/parse-types.js';

/** Método concreto que produjo la mención de relación. */
export type RelationshipExtractionMethod =
  | 'dictionary'
  | 'rules'
  | 'llm'
  | 'structural'
  | 'pattern';

/**
 * Estado epistémico de una relación consolidada: lo inferido no cuenta como hecho
 * hasta confirmación explícita.
 */
export type RelationshipVerificationStatus = 'inferred' | 'confirmed';

/** Entidad resuelta disponible para extractores que necesitan menciones previas. */
export interface RelationshipEntityRef {
  readonly id: string;
  readonly label?: string | undefined;
  readonly type?: string | undefined;
}

/**
 * Mención de relación emitida por un {@link RelationshipProvider} con evidencia
 * localizable en el documento.
 */
export interface RelationshipMention {
  readonly source: string;
  readonly target: string;
  readonly type: string;
  readonly directed?: boolean | undefined;
  /** Certeza epistémica en `[0, 1]`. */
  readonly confidence: number;
  /** Relevancia operativa opcional; si falta, el motor la deriva de la evidencia. */
  readonly weight?: number | undefined;
  /** Similitud semántica o de patrón en `[0, 1]` cuando aplique. */
  readonly similarity?: number | undefined;
  readonly origin: ProvenanceOrigin;
  /** Nombre del provider que emitió la mención. */
  readonly provider: string;
  readonly method: RelationshipExtractionMethod;
  readonly documentId: string;
  readonly chunkId: string;
  readonly textRange?: SourceTextRange | undefined;
}

export interface ExtractRelationshipsInput {
  readonly documentId: string;
  readonly chunkId: string;
  readonly text: string;
  readonly chunkRange: SourceTextRange;
  readonly entities?: readonly RelationshipEntityRef[] | undefined;
}

export interface ExtractRelationshipsOptions {
  readonly allowedTypes?: readonly string[] | undefined;
}

export interface ExtractRelationshipsResult {
  readonly documentId: string;
  readonly chunkId: string;
  readonly mentions: readonly RelationshipMention[];
}

export function isRelationshipExtractionMethod(
  value: string,
): value is RelationshipExtractionMethod {
  return (
    value === 'dictionary' ||
    value === 'rules' ||
    value === 'llm' ||
    value === 'structural' ||
    value === 'pattern'
  );
}