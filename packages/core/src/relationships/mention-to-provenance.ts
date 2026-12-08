import type { RelationshipMention } from '@caeher/knowledge-graph-contracts';
import type { ProvenanceInput } from '@caeher/knowledge-graph-graph-model';

export function mentionToProvenance(
  mention: RelationshipMention,
): ProvenanceInput {
  const base: ProvenanceInput = {
    origin: mention.origin,
    provider: mention.provider,
    method: mention.method,
    confidence: mention.confidence,
    documentId: mention.documentId,
    chunkId: mention.chunkId,
  };
  if (mention.textRange === undefined) {
    return base;
  }
  return {
    ...base,
    textRange: mention.textRange,
  };
}
