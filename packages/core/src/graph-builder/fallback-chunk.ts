import type { DocumentChunk } from '@caeher/knowledge-graph-contracts';
import { deriveChunkId } from '@caeher/knowledge-graph-graph-model';

/** Un único fragmento que cubre todo el documento. */
export async function chunkDocumentFallback(
  documentId: string,
  text: string,
): Promise<DocumentChunk> {
  const id = await deriveChunkId({
    documentId,
    content: text,
    occurrence: 0,
  });
  return {
    id,
    documentId,
    text,
    range: { start: 0, end: text.length },
    occurrence: 0,
    detectedLanguage: 'und',
  };
}
