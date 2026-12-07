import type { RelationshipMention } from '@knowledge-graph/contracts';
import {
  deriveEdgeId,
  normalizeEdgeInput,
  normalizeProvenance,
  type GraphEdge,
  type Provenance,
} from '@knowledge-graph/graph-model';

import { aggregateRelationshipMetrics } from './aggregate-relationship-metrics.js';
import { mentionToProvenance } from './mention-to-provenance.js';
import {
  provenanceFingerprint,
  provenanceFingerprintFromMention,
} from './provenance-fingerprint.js';
import { passesRelationshipThresholds } from './relationship-thresholds.js';
import { pruneRelationships } from './relationship-pruning.js';
import {
  RELATIONSHIP_SIMILARITY_METADATA_KEY,
  RELATIONSHIP_VERIFICATION_METADATA_KEY,
  type RelationshipEngineConfig,
} from './relationship-engine-types.js';
import { deriveRelationshipVerificationStatus } from './relationship-verification.js';

export interface SynthesizeRelationshipsResult {
  readonly edges: readonly GraphEdge[];
  readonly prunedIds: readonly string[];
}

function groupKey(mention: RelationshipMention): string {
  const directed = mention.directed ?? true;
  return JSON.stringify({
    source: mention.source,
    target: mention.target,
    type: mention.type,
    directed,
  });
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

  const provenance = mergeProvenanceLists(
    existing?.provenance ?? [],
    mentions,
  );
  const metrics = aggregateRelationshipMetrics(mentions, config);
  const verificationStatus = deriveRelationshipVerificationStatus(provenance);
  const createdAt = existing?.createdAt ?? new Date().toISOString();
  const metadata = {
    ...(existing?.metadata ?? {}),
    [RELATIONSHIP_VERIFICATION_METADATA_KEY]: verificationStatus,
    ...(metrics.similarity === undefined
      ? {}
      : { [RELATIONSHIP_SIMILARITY_METADATA_KEY]: metrics.similarity }),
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
  for (const mention of mentions) {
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
            | number
            | undefined) ?? undefined,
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
  return buildEdgeFromMentions(mentions, config, existing);
}