import type { RelationshipVerificationStatus } from '@knowledge-graph/contracts';
import type { Provenance } from '@knowledge-graph/graph-model';

export function deriveRelationshipVerificationStatus(
  provenance: readonly Provenance[],
): RelationshipVerificationStatus {
  if (provenance.length === 0) {
    return 'inferred';
  }
  if (
    provenance.some(
      (item) => item.origin === 'manual' || item.origin === 'explicit',
    )
  ) {
    return 'confirmed';
  }
  if (provenance.some((item) => item.method === 'llm')) {
    return 'inferred';
  }
  if (
    provenance.every(
      (item) => item.origin === 'inferred' || item.origin === 'semantic',
    )
  ) {
    return 'inferred';
  }
  return 'confirmed';
}
