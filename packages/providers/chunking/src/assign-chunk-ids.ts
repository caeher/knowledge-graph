import type { SourceTextRange } from '@caeher/knowledge-graph-contracts';
import { deriveChunkId } from '@caeher/knowledge-graph-graph-model';

import type { DocumentChunk } from './chunking-types.js';

export async function assignChunkIds(
  documentId: string,
  source: string,
  ranges: readonly SourceTextRange[],
  detectedLanguage: string,
): Promise<readonly DocumentChunk[]> {
  const occurrences = new Map<string, number>();
  const chunks: DocumentChunk[] = [];
  for (const range of ranges) {
    const text = source.slice(range.start, range.end);
    const occurrence = occurrences.get(text) ?? 0;
    occurrences.set(text, occurrence + 1);
    chunks.push({
      id: await deriveChunkId({ documentId, content: text, occurrence }),
      documentId,
      text,
      range,
      occurrence,
      detectedLanguage,
    });
  }
  return chunks;
}
