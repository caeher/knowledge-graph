import {
  GraphModelValidationError,
  assertConfidenceInRange,
} from './validation.js';

/** Origen epistémico de una evidencia individual. */
export type ProvenanceOrigin =
  'explicit' | 'extracted' | 'structural' | 'inferred' | 'semantic' | 'manual';

/** Rango de caracteres dentro de un documento fuente. */
export interface TextRange {
  readonly start: number;
  readonly end: number;
}

/** Evidencia atómica que respalda un nodo o una relación. */
export interface Provenance {
  readonly origin: ProvenanceOrigin;
  readonly provider?: string;
  readonly method?: string;
  readonly confidence?: number;
  readonly documentId?: string;
  readonly chunkId?: string;
  readonly textRange?: TextRange;
}

export interface ProvenanceInput {
  readonly origin: ProvenanceOrigin;
  readonly provider?: string;
  readonly method?: string;
  readonly confidence?: number;
  readonly documentId?: string;
  readonly chunkId?: string;
  readonly textRange?: TextRange;
}

function normalizeTextRange(range: TextRange): TextRange {
  if (
    !Number.isFinite(range.start) ||
    !Number.isFinite(range.end) ||
    range.start < 0 ||
    range.end < range.start
  ) {
    throw new GraphModelValidationError(
      'textRange',
      range.start,
      `Invalid text range: start=${String(range.start)}, end=${String(range.end)}.`,
    );
  }
  return { start: range.start, end: range.end };
}

export function normalizeProvenance(input: ProvenanceInput): Provenance {
  if (input.confidence !== undefined) {
    assertConfidenceInRange(input.confidence, 'provenance.confidence');
  }
  const textRange =
    input.textRange === undefined
      ? undefined
      : normalizeTextRange(input.textRange);

  let provenance: Provenance = { origin: input.origin };
  if (input.provider !== undefined) {
    provenance = { ...provenance, provider: input.provider };
  }
  if (input.method !== undefined) {
    provenance = { ...provenance, method: input.method };
  }
  if (input.confidence !== undefined) {
    provenance = { ...provenance, confidence: input.confidence };
  }
  if (input.documentId !== undefined) {
    provenance = { ...provenance, documentId: input.documentId };
  }
  if (input.chunkId !== undefined) {
    provenance = { ...provenance, chunkId: input.chunkId };
  }
  if (textRange !== undefined) {
    provenance = { ...provenance, textRange };
  }
  return provenance;
}
