import type { RelationshipVerificationStatus } from '@caeher/knowledge-graph-contracts';
import type { Provenance } from '@caeher/knowledge-graph-graph-model';
import { isProvenanceConfirmed } from '@caeher/knowledge-graph-query-engine';

/** Mismo criterio que `graph.query().verified()`. */
export function deriveRelationshipVerificationStatus(
  provenance: readonly Provenance[],
): RelationshipVerificationStatus {
  return isProvenanceConfirmed(provenance) ? 'confirmed' : 'inferred';
}
