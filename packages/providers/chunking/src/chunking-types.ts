import type {
  ParsedDocument,
  SourceTextRange,
} from '@caeher/knowledge-graph-contracts';

import type { SemanticChunkingOptions } from './semantic-chunk-types.js';

/** Texto normalizado con mapa de offsets hacia el documento original (UTF-16). */
export interface NormalizedSource {
  readonly text: string;
  /**
   * Para cada índice normalizado `i`, índice en el original donde comienza
   * el código UTF-16 correspondiente.
   */
  readonly originalIndices: readonly number[];
  readonly detectedLanguage: string;
}

export interface DocumentChunk {
  readonly id: string;
  readonly documentId: string;
  /** Subcadena exacta del documento original en {@link range}. */
  readonly text: string;
  readonly range: SourceTextRange;
  /** Índice estable del mismo contenido en el documento (para {@link deriveChunkId}). */
  readonly occurrence: number;
  readonly detectedLanguage: string;
}

export type ChunkingStrategy = 'fixed' | 'recursive' | 'semantic';

export interface ChunkDocumentInput {
  readonly documentId: string;
  readonly source: string;
  readonly parsed: ParsedDocument;
}

export interface ChunkDocumentOptions {
  readonly strategy?: ChunkingStrategy | undefined;
  readonly maxTokens?: number | undefined;
  /** Tokens repetidos del chunk anterior, como máximo la mitad de `maxTokens`. */
  readonly overlapTokens?: number | undefined;
  readonly semantic?: SemanticChunkingOptions | undefined;
}

export interface ChunkDocumentResult {
  readonly normalized: NormalizedSource;
  readonly chunks: readonly DocumentChunk[];
}

export interface NormalizeSourceInput {
  readonly source: string;
}
