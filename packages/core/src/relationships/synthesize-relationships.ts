import {
  compareIds,
  type RelationshipMention,
} from '@caeher/knowledge-graph-contracts';
import {
  deriveEdgeId,
  normalizeEdgeInput,
  normalizeProvenance,
  serializeCanonicalJson,
  type GraphEdge,
  type JsonValue,
  type Provenance,
} from '@caeher/knowledge-graph-graph-model';

import {
  aggregateEvidenceMetrics,
  evidenceFromProvenance,
} from './aggregate-relationship-metrics.js';
import { mentionToProvenance } from './mention-to-provenance.js';
import {
  provenanceFingerprint,
  provenanceFingerprintFromMention,
} from './provenance-fingerprint.js';
import { passesRelationshipThresholds } from './relationship-thresholds.js';
import { pruneRelationships } from './relationship-pruning.js';
import {
  RELATIONSHIP_EVIDENCE_METADATA_KEY,
  RELATIONSHIP_SIMILARITY_METADATA_KEY,
  RELATIONSHIP_VERIFICATION_METADATA_KEY,
  type RelationshipEngineConfig,
} from './relationship-engine-types.js';
import { deriveRelationshipVerificationStatus } from './relationship-verification.js';

export interface SynthesizeRelationshipsResult {
  readonly edges: readonly GraphEdge[];
  readonly prunedIds: readonly string[];
}

/** Sin dirección, `A–B` y `B–A` son la misma relación. */
function withStableEndpoints(
  mention: RelationshipMention,
): RelationshipMention {
  return mention.directed === false && mention.source > mention.target
    ? { ...mention, source: mention.target, target: mention.source }
    : mention;
}

function groupKey(mention: RelationshipMention): string {
  return JSON.stringify([
    mention.source,
    mention.target,
    mention.type,
    mention.directed ?? true,
  ]);
}

/** `Provenance` no admite el chunk vecino ni el modelo: se guardan como metadatos. */
function semanticEvidence(
  mentions: readonly RelationshipMention[],
  existing: GraphEdge | undefined,
): JsonValue[] {
  const previous = existing?.metadata[RELATIONSHIP_EVIDENCE_METADATA_KEY];
  const items = new Map<string, JsonValue>();
  for (const item of Array.isArray(previous) ? previous : []) {
    items.set(serializeCanonicalJson(item), item);
  }
  for (const mention of mentions) {
    if (mention.relatedChunkId === undefined && mention.model === undefined) {
      continue;
    }
    const item = {
      documentId: mention.documentId,
      chunkId: mention.chunkId,
      provider: mention.provider,
      ...(mention.relatedChunkId === undefined
        ? {}
        : { relatedChunkId: mention.relatedChunkId }),
      ...(mention.model === undefined ? {} : { model: mention.model }),
      ...(mention.similarity === undefined
        ? {}
        : { similarity: mention.similarity }),
    };
    items.set(serializeCanonicalJson(item), item);
  }
  return [...items.entries()]
    .sort(([left], [right]) => compareIds(left, right))
    .map(([, item]) => item);
}

function mergeProvenanceLists(
  existing: readonly Provenance[],
  mentions: readonly RelationshipMention[],
): Provenance[] {
  const seen = new Set(existing.map((item) => provenanceFingerprint(item)));
  const merged = [...existing];
  for (const mention of mentions) {
    const fingerprint = provenanceFingerprintFromMention(mention);
    if (seen.has(fingerprint)) {
      continue;
    }
    seen.add(fingerprint);
    merged.push(normalizeProvenance(mentionToProvenance(mention)));
  }
  return merged;
}

async function buildEdgeFromMentions(
  mentions: readonly RelationshipMention[],
  config: RelationshipEngineConfig,
  existing: GraphEdge | undefined,
): Promise<GraphEdge> {
  const [first] = mentions;
  const directed = first!.directed ?? true;
  const id = await deriveEdgeId({
    sourceId: first!.source,
    targetId: first!.target,
    type: first!.type,
    directed,
  });

  const provenance = mergeProvenanceLists(existing?.provenance ?? [], mentions);
  const previousSimilarity =
    existing?.metadata[RELATIONSHIP_SIMILARITY_METADATA_KEY];
  const metrics = aggregateEvidenceMetrics(
    [
      ...(existing?.provenance ?? []).map(evidenceFromProvenance),
      ...mentions.map((mention) => ({
        fingerprint: provenanceFingerprintFromMention(mention),
        confidence: mention.confidence,
        weight: mention.weight,
        similarity: mention.similarity,
      })),
    ],
    config,
  );
  const similarity =
    typeof previousSimilarity === 'number'
      ? Math.max(previousSimilarity, metrics.similarity ?? 0)
      : metrics.similarity;
  const evidence = semanticEvidence(mentions, existing);
  const verificationStatus = deriveRelationshipVerificationStatus(provenance);
  const createdAt = existing?.createdAt ?? new Date().toISOString();
  const metadata = {
    ...(existing?.metadata ?? {}),
    [RELATIONSHIP_VERIFICATION_METADATA_KEY]: verificationStatus,
    ...(similarity === undefined
      ? {}
      : { [RELATIONSHIP_SIMILARITY_METADATA_KEY]: similarity }),
    ...(evidence.length === 0
      ? {}
      : { [RELATIONSHIP_EVIDENCE_METADATA_KEY]: evidence }),
  };

  return normalizeEdgeInput({
    id,
    source: first!.source,
    target: first!.target,
    type: first!.type,
    directed,
    confidence: metrics.confidence,
    weight: metrics.weight,
    properties: { ...(existing?.properties ?? {}) },
    metadata,
    provenance,
    createdAt,
    updatedAt: new Date().toISOString(),
  });
}

export async function synthesizeRelationships(
  mentions: readonly RelationshipMention[],
  config: RelationshipEngineConfig = {},
): Promise<SynthesizeRelationshipsResult> {
  const groups = new Map<string, RelationshipMention[]>();
  for (const raw of mentions) {
    const mention = withStableEndpoints(raw);
    const key = groupKey(mention);
    const bucket = groups.get(key) ?? [];
    bucket.push(mention);
    groups.set(key, bucket);
  }

  const built: GraphEdge[] = [];
  for (const group of groups.values()) {
    built.push(await buildEdgeFromMentions(group, config, undefined));
  }

  const thresholdRules = config.thresholdRules ?? [];
  const afterThresholds = built.filter((edge) =>
    passesRelationshipThresholds(
      edge,
      thresholdRules,
      config.defaultThresholds,
      {
        similarity:
          (edge.metadata[RELATIONSHIP_SIMILARITY_METADATA_KEY] as
            number | undefined) ?? undefined,
      },
    ),
  );

  const { kept, prunedIds } = pruneRelationships(
    afterThresholds,
    config.pruning,
  );
  return { edges: kept, prunedIds };
}

export async function mergeRelationshipEdge(
  existing: GraphEdge,
  mentions: readonly RelationshipMention[],
  config: RelationshipEngineConfig = {},
): Promise<GraphEdge> {
  if (mentions.length === 0) {
    return existing;
  }
  return buildEdgeFromMentions(
    mentions.map(withStableEndpoints),
    config,
    existing,
  );
}
