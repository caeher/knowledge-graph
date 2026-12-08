import type { ProvenanceInput } from '@caeher/knowledge-graph-graph-model';
import type { GraphEdge, GraphNode } from '@caeher/knowledge-graph-graph-model';
import type { VectorStoredRecord } from '@caeher/knowledge-graph-contracts';

export type EntityMergeAuthorshipKind = 'manual' | 'automatic';

export interface EntityMergeAuthorship {
  readonly kind: EntityMergeAuthorshipKind;
  readonly actor?: string | undefined;
}

export type EntityPropertyMergeStrategy =
  | 'keep-canonical'
  | 'overwrite-with-incoming'
  | 'combine-unique-arrays'
  | 'prefer-non-empty';

export interface EntityPropertyMergeResolverContext {
  readonly key: string;
  readonly canonical: unknown;
  readonly incoming: unknown;
  readonly sourceNodeId: string;
}

export type EntityPropertyMergeResolver = (
  context: EntityPropertyMergeResolverContext,
) => unknown;

export type EntityPropertyMergePolicy =
  EntityPropertyMergeStrategy | EntityPropertyMergeResolver;

export interface EntityMergeInput {
  readonly sourceIds: readonly string[];
  readonly canonicalId?: string | undefined;
  readonly evidence?: readonly ProvenanceInput[] | undefined;
  readonly score?: number | undefined;
  readonly authorship: EntityMergeAuthorship;
  /** Política por defecto para claves de `properties`. */
  readonly properties?: EntityPropertyMergePolicy | undefined;
  /** Política por clave en `properties`. */
  readonly propertyKeys?:
    Readonly<Record<string, EntityPropertyMergePolicy>> | undefined;
}

export interface EntityMergeSnapshot {
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
  readonly vectors: Readonly<Record<string, readonly VectorStoredRecord[]>>;
}

export interface EntityMergeRecord {
  readonly id: string;
  readonly canonicalId: string;
  readonly sourceIds: readonly string[];
  readonly absorbedIds: readonly string[];
  readonly evidence: readonly ProvenanceInput[];
  readonly score?: number | undefined;
  readonly authorship: EntityMergeAuthorship;
  readonly mergedAt: string;
  /** Orden de aplicación; distingue fusiones del mismo milisegundo. */
  readonly sequence?: number | undefined;
  readonly snapshot: EntityMergeSnapshot;
}

export interface EntityMergeResult {
  readonly record: EntityMergeRecord;
  readonly node: GraphNode;
}

export interface EntitySplitResult {
  readonly restoredNodeIds: readonly string[];
}

export type EntityReviewCandidateStatus = 'pending';

export interface EntityMergeReviewCandidate {
  readonly id: string;
  readonly sourceIds: readonly string[];
  readonly suggestedCanonicalId?: string | undefined;
  readonly evidence: readonly ProvenanceInput[];
  readonly score?: number | undefined;
  readonly status: EntityReviewCandidateStatus;
  readonly proposedAt: string;
  readonly authorship: EntityMergeAuthorship;
}

export interface EntityMergeReviewCandidateInput {
  readonly sourceIds: readonly string[];
  readonly suggestedCanonicalId?: string | undefined;
  readonly evidence?: readonly ProvenanceInput[] | undefined;
  readonly score?: number | undefined;
  readonly authorship?: EntityMergeAuthorship | undefined;
}

export interface EntityMergeProposeResult {
  readonly accepted: boolean;
  readonly candidate?: EntityMergeReviewCandidate | undefined;
  readonly reason?: string | undefined;
}

/** Estado serializable en `GraphMetadata.properties.entityIdentity`. */
export interface SerializedEntityIdentityStateV1 {
  readonly version: 1;
  readonly redirects: Readonly<Record<string, string>>;
  readonly rejectedPairKeys: readonly string[];
  readonly mergeRecords: Readonly<Record<string, EntityMergeRecord>>;
  readonly reviewCandidates: readonly EntityMergeReviewCandidate[];
}

export interface EntityIdentityState {
  redirects: Map<string, string>;
  rejectedPairKeys: Set<string>;
  mergeRecords: Map<string, EntityMergeRecord>;
  reviewCandidates: EntityMergeReviewCandidate[];
}
