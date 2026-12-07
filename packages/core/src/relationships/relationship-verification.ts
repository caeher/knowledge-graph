import type { RelationshipVerificationStatus } from '@knowledge-graph/contracts';
import type { Provenance } from '@knowledge-graph/graph-model';
import { isProvenanceConfirmed } from '@knowledge-graph/query-engine';

/** Mismo criterio que `graph.query().verified()`. */
export function deriveRelationshipVerificationStatus(
  provenance: readonly Provenance[],
): RelationshipVerificationStatus {
  return isProvenanceConfirmed(provenance) ? 'confirmed' : 'inferred';
}
