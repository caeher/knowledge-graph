import type { SourceTextRange } from '../parse/parse-types.js';

/** Tipos de entidad admitidos por los extractores basados en esquema. */
export const ENTITY_EXTRACTION_TYPES = [
  'person',
  'organization',
  'location',
  'technology',
  'concept',
] as const;

export type EntityExtractionType = (typeof ENTITY_EXTRACTION_TYPES)[number];

/** Método concreto que produjo la mención. */
export type EntityExtractionMethod = 'dictionary' | 'rules' | 'llm';

/**
 * Esquema de tipos permitidos para una extracción (p. ej. limitar el LLM
 * a un subconjunto del registro del grafo).
 */
export interface EntityExtractionSchema {
  readonly allowedTypes: readonly EntityExtractionType[];
}

/** Mención verificable con procedencia y rango dentro del fragmento analizado. */
export interface EntityMention {
  /** Forma literal tal como aparece en el texto del chunk. */
  readonly text: string;
  readonly type: EntityExtractionType;
  /** Certeza epistémica en `[0, 1]`. */
  readonly confidence: number;
  /** Intervalo semiabierto UTF-16 relativo a {@link ExtractEntitiesInput.text}. */
  readonly range: SourceTextRange;
  /** Nombre del provider que emitió la mención (`name` del {@link EntityProvider}). */
  readonly provider: string;
  readonly method: EntityExtractionMethod;
  /**
   * Etiqueta canónica cuando el método la conoce (p. ej. entrada de diccionario).
   */
  readonly canonical?: string | undefined;
}

export interface ExtractEntitiesInput {
  readonly documentId: string;
  readonly chunkId: string;
  /** Texto del chunk donde se buscan menciones. */
  readonly text: string;
  /**
   * Rango del chunk en coordenadas del documento original; útil para evidencia
   * aguas arriba sin recalcular offsets.
   */
  readonly chunkRange: SourceTextRange;
}

export interface ExtractEntitiesOptions {
  readonly schema?: EntityExtractionSchema | undefined;
}

export interface ExtractEntitiesResult {
  readonly documentId: string;
  readonly chunkId: string;
  readonly mentions: readonly EntityMention[];
}

export function isEntityExtractionType(
  value: string,
): value is EntityExtractionType {
  return (ENTITY_EXTRACTION_TYPES as readonly string[]).includes(value);
}
