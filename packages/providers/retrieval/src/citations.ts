import type { GraphNode } from '@knowledge-graph/graph-model';

import type { RetrievalCitation } from './retrieval-types.js';

/** Cita documental de un nodo: documento y rango de caracteres. */
export function citeNode(node: GraphNode): RetrievalCitation | undefined {
  for (const item of node.provenance) {
    if (item.documentId === undefined || item.textRange === undefined) {
      continue;
    }
    return {
      documentId: item.documentId,
      ...(item.chunkId === undefined ? {} : { chunkId: item.chunkId }),
      textRange: { start: item.textRange.start, end: item.textRange.end },
    };
  }
  return undefined;
}

export function citationKey(citation: RetrievalCitation): string {
  return `${citation.documentId}:${String(citation.textRange.start)}-${String(citation.textRange.end)}:${citation.chunkId ?? ''}`;
}
