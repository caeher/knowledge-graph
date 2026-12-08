import type { RetrievalCitation } from '@caeher/knowledge-graph-contracts';
import type { GraphEdge, GraphNode } from '@caeher/knowledge-graph-graph-model';

import type { AccessPolicy } from './access-filter.js';

/** Primera evidencia citable de un elemento: documento y rango de caracteres. */
export function citeElement(
  element: GraphNode | GraphEdge,
  policy: Pick<AccessPolicy, 'visibleProvenance'>,
): RetrievalCitation | undefined {
  for (const item of policy.visibleProvenance(element)) {
    if (item.documentId !== undefined && item.textRange !== undefined) {
      return {
        documentId: item.documentId,
        ...(item.chunkId === undefined ? {} : { chunkId: item.chunkId }),
        textRange: { start: item.textRange.start, end: item.textRange.end },
      };
    }
  }
  return undefined;
}

export function citationKey(citation: RetrievalCitation): string {
  const { start, end } = citation.textRange;
  return JSON.stringify([citation.documentId, start, end, citation.chunkId]);
}
