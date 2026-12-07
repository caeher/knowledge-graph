import type { SourceTextRange } from '@knowledge-graph/contracts';
import { deriveChunkId } from '@knowledge-graph/graph-model';

import type { DocumentChunk } from './chunking-types.js';
import { mapNormalizedRangeToOriginal } from './range-mapping.js';

export interface RawChunkSpan {
  readonly normalizedStart: number;
  readonly normalizedEnd: number;
}

export async function assignChunkIds(
  documentId: string,
  source: string,
  originalIndices: readonly number[],
  spans: readonly RawChunkSpan[],
  detectedLanguage: string,
): Promise<readonly DocumentChunk[]> {
  const occurrenceByContent = new Map<string, number>();
  const chunks: DocumentChunk[] = [];

  for (const span of spans) {
    const range = mapNormalizedRangeToOriginal(
      span.normalizedStart,
      span.normalizedEnd,
      originalIndices,
      source.length,
    );
    const text = sliceByRange(source, range);
    const previous = occurrenceByContent.get(text) ?? 0;
    occurrenceByContent.set(text, previous + 1);
    const id = await deriveChunkId({
      documentId,
      content: text,
      occurrence: previous,
    });
    chunks.push({
      id,
      documentId,
      text,
      range,
      occurrence: previous,
      detectedLanguage,
    });
  }

  return chunks;
}

function sliceByRange(source: string, range: SourceTextRange): string {
  return source.slice(range.start, range.end);
}
