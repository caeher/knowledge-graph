import type { ParsedDocument, SourceTextRange } from '../parse/parse-types.js';

/** Texto normalizado con mapa de offsets hacia el documento original (UTF-16). */
export interface NormalizedSource {
  readonly text: string;
  readonly originalIndices: readonly number[];
  readonly detectedLanguage: string;
}

export interface DocumentChunk {
  readonly id: string;
  readonly documentId: string;
  readonly text: string;
  readonly range: SourceTextRange;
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
  readonly overlapTokens?: number | undefined;
}

export interface ChunkDocumentResult {
  readonly normalized?: NormalizedSource | undefined;
  readonly chunks: readonly DocumentChunk[];
}
