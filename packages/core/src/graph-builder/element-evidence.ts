import type { JsonValue } from '@caeher/knowledge-graph-contracts';
import type {
  GraphEdge,
  GraphNode,
  Provenance,
} from '@caeher/knowledge-graph-graph-model';

import { aggregateProvenanceMetrics } from '../relationships/aggregate-relationship-metrics.js';
import { provenanceFingerprint } from '../relationships/provenance-fingerprint.js';
import {
  RELATIONSHIP_EVIDENCE_METADATA_KEY,
  RELATIONSHIP_SIMILARITY_METADATA_KEY,
  RELATIONSHIP_VERIFICATION_METADATA_KEY,
  type RelationshipEngineConfig,
} from '../relationships/relationship-engine-types.js';
import { deriveRelationshipVerificationStatus } from '../relationships/relationship-verification.js';

type Metadata = GraphEdge['metadata'];

export function hasManualProvenance(element: {
  readonly provenance: readonly Provenance[];
}): boolean {
  return element.provenance.some((item) => item.origin === 'manual');
}

/** Evidencia que sobrevive al retirar documentos; la `manual` nunca se retira. */
export function remainingProvenance(
  items: readonly Provenance[],
  retired: ReadonlySet<string>,
): Provenance[] {
  return items.filter(
    (item) =>
      item.origin === 'manual' ||
      item.documentId === undefined ||
      !retired.has(item.documentId),
  );
}

export function mergeProvenance(
  existing: readonly Provenance[],
  incoming: readonly Provenance[],
): Provenance[] {
  const merged = new Map<string, Provenance>();
  for (const item of [...existing, ...incoming]) {
    const fingerprint = provenanceFingerprint(item);
    const current = merged.get(fingerprint);
    if (
      current === undefined ||
      (item.confidence ?? 1) > (current.confidence ?? 1)
    ) {
      merged.set(fingerprint, item);
    }
  }
  return [...merged.values()];
}

/** Una palabra clave pesa lo que su mejor aparición; el resto conserva su peso. */
export function nodeWeight(
  node: Pick<GraphNode, 'type' | 'weight'>,
  provenance: readonly Provenance[],
): number {
  if (node.type !== 'keyword' || provenance.length === 0) {
    return node.weight;
  }
  return Math.max(...provenance.map((item) => item.confidence ?? 1));
}

export function omitKeys(
  metadata: Metadata,
  keys: readonly string[],
): Metadata {
  return Object.fromEntries(
    Object.entries(metadata).filter(([key]) => !keys.includes(key)),
  );
}

/** Metadatos que calcula el motor y que no son anotaciones del usuario. */
export const DERIVED_EDGE_METADATA_KEYS: readonly string[] = [
  RELATIONSHIP_EVIDENCE_METADATA_KEY,
  RELATIONSHIP_SIMILARITY_METADATA_KEY,
  RELATIONSHIP_VERIFICATION_METADATA_KEY,
];

function evidenceItems(
  metadata: Metadata,
): readonly Readonly<Record<string, JsonValue>>[] {
  const raw = metadata[RELATIONSHIP_EVIDENCE_METADATA_KEY];
  return Array.isArray(raw)
    ? (raw as Readonly<Record<string, JsonValue>>[])
    : [];
}

/** Recalcula los metadatos derivados para la evidencia que queda. */
export function derivedEdgeMetadata(
  metadata: Metadata,
  provenance: readonly Provenance[],
): Metadata {
  const base = omitKeys(metadata, DERIVED_EDGE_METADATA_KEYS);
  if (!(RELATIONSHIP_VERIFICATION_METADATA_KEY in metadata)) {
    return base;
  }
  const chunks = new Set(provenance.map((item) => item.chunkId));
  const previous = evidenceItems(metadata);
  const evidence = previous.filter((item) =>
    chunks.has(item['chunkId'] as string),
  );
  const similarities = evidence
    .map((item) => item['similarity'])
    .filter((value): value is number => typeof value === 'number');
  const similarity =
    previous.length === 0
      ? metadata[RELATIONSHIP_SIMILARITY_METADATA_KEY]
      : similarities.length === 0
        ? undefined
        : Math.max(...similarities);
  return {
    ...base,
    [RELATIONSHIP_VERIFICATION_METADATA_KEY]:
      deriveRelationshipVerificationStatus(provenance),
    ...(similarity === undefined
      ? {}
      : { [RELATIONSHIP_SIMILARITY_METADATA_KEY]: similarity }),
    ...(evidence.length === 0
      ? {}
      : { [RELATIONSHIP_EVIDENCE_METADATA_KEY]: evidence as JsonValue[] }),
  };
}

/**
 * Relación con la evidencia indicada. Peso y confianza salen siempre del mismo
 * cálculo, salvo en las manuales, donde manda lo que fijó el usuario.
 */
export function withEdgeEvidence(
  edge: GraphEdge,
  provenance: readonly Provenance[],
  engine: RelationshipEngineConfig | undefined,
): GraphEdge {
  const metadata = derivedEdgeMetadata(edge.metadata, provenance);
  if (hasManualProvenance({ provenance })) {
    return { ...edge, provenance, metadata };
  }
  const { weight, confidence } = aggregateProvenanceMetrics(provenance, engine);
  return { ...edge, provenance, metadata, weight, confidence };
}
