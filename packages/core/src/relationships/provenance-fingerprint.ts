import type { RelationshipMention } from '@caeher/knowledge-graph-contracts';
import type { Provenance } from '@caeher/knowledge-graph-graph-model';

function stableRange(
  range: { readonly start: number; readonly end: number } | undefined,
): { readonly start: number; readonly end: number } | null {
  if (range === undefined) {
    return null;
  }
  return { start: range.start, end: range.end };
}

export function provenanceFingerprintFromMention(
  mention: RelationshipMention,
): string {
  return JSON.stringify({
    origin: mention.origin,
    provider: mention.provider,
    method: mention.method,
    documentId: mention.documentId,
    chunkId: mention.chunkId,
    textRange: stableRange(mention.textRange),
  });
}

export function provenanceFingerprint(provenance: Provenance): string {
  return JSON.stringify({
    origin: provenance.origin,
    provider: provenance.provider,
    method: provenance.method,
    documentId: provenance.documentId,
    chunkId: provenance.chunkId,
    textRange: stableRange(provenance.textRange),
  });
}
