import type {
  NodeInput,
  ProvenanceOrigin,
} from '@caeher/knowledge-graph-graph-model';

import type { ParsedDocument, SourceTextRange } from '../parse/parse-types.js';

/** Método concreto que produjo la mención de relación. */
export type RelationshipExtractionMethod =
  'dictionary' | 'rules' | 'llm' | 'structural' | 'pattern';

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
  readonly properties?: Readonly<Record<string, string>> | undefined;
  /** Aparición en el chunk, relativa a {@link ExtractRelationshipsInput.text}. */
  readonly textRange?: SourceTextRange | undefined;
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
  /** Intervalo semiabierto UTF-16 en coordenadas del documento original. */
  readonly textRange?: SourceTextRange | undefined;
  /** Chunk vecino que justifica una relación ``SIMILAR_TO``. */
  readonly relatedChunkId?: string | undefined;
  /** Modelo de embeddings que produjo los vectores comparados. */
  readonly model?: string | undefined;
}

export type RelationshipWarningCode =
  | 'ambiguous-link'
  | 'unresolved-link'
  | 'missing-entity'
  | 'missing-quote'
  | 'disallowed-type'
  | 'pending-type';

export interface RelationshipWarning {
  readonly code: RelationshipWarningCode;
  readonly message: string;
  readonly target?: string | undefined;
  readonly range?: SourceTextRange | undefined;
}

export interface ExtractRelationshipsInput {
  readonly documentId: string;
  readonly chunkId: string;
  readonly text: string;
  readonly chunkRange: SourceTextRange;
  readonly entities?: readonly RelationshipEntityRef[] | undefined;
  /** Documento parseado; los extractores estructurales leen enlaces, secciones y etiquetas. */
  readonly parsed?: ParsedDocument | undefined;
  /** Ruta o identificador de archivo para resolver wikilinks y enlaces relativos. */
  readonly path?: string | undefined;
  readonly title?: string | undefined;
  readonly aliases?: readonly string[] | undefined;
}

export interface ExtractRelationshipsOptions {
  readonly allowedTypes?: readonly string[] | undefined;
}

export interface RelationshipDiscardCounts {
  readonly missingEntity: number;
  readonly missingQuote: number;
  readonly disallowedType: number;
  readonly total: number;
}

export interface ExtractRelationshipsResult {
  readonly documentId: string;
  readonly chunkId: string;
  readonly mentions: readonly RelationshipMention[];
  /** Nodos que necesitan las menciones: secciones, etiquetas, notas pendientes. */
  readonly nodes?: readonly NodeInput[] | undefined;
  readonly warnings?: readonly RelationshipWarning[] | undefined;
  readonly discarded?: RelationshipDiscardCounts | undefined;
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

export function isRelationshipWarningCode(
  value: string,
): value is RelationshipWarningCode {
  return (
    value === 'ambiguous-link' ||
    value === 'unresolved-link' ||
    value === 'missing-entity' ||
    value === 'missing-quote' ||
    value === 'disallowed-type' ||
    value === 'pending-type'
  );
}
