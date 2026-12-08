import type { RelationshipMention } from '@caeher/knowledge-graph-contracts';
import {
  DEFAULT_RELATIONSHIP_ENGINE_CONFIG,
  type ConfidenceAggregationStrategy,
  type RelationshipEngineConfig,
  type RelationshipWeightMode,
} from './relationship-engine-types.js';
import type { Provenance } from '@caeher/knowledge-graph-graph-model';

import {
  provenanceFingerprint,
  provenanceFingerprintFromMention,
} from './provenance-fingerprint.js';

function aggregateConfidence(
  confidences: readonly number[],
  strategy: ConfidenceAggregationStrategy,
  cap: number,
): number {
  if (confidences.length === 0) {
    return 0;
  }
  switch (strategy) {
    case 'max':
      return Math.min(cap, Math.max(...confidences));
    case 'mean': {
      const mean =
        confidences.reduce((sum, value) => sum + value, 0) / confidences.length;
      return Math.min(cap, mean);
    }
    case 'sum-capped':
      return Math.min(
        cap,
        confidences.reduce((sum, value) => sum + value, 0),
      );
    default: {
      const _exhaustive: never = strategy;
      return _exhaustive;
    }
  }
}

export interface RelationshipEvidence {
  readonly fingerprint: string;
  readonly confidence: number;
  readonly weight?: number | undefined;
  readonly similarity?: number | undefined;
}

function mentionWeight(mention: RelationshipEvidence): number {
  return mention.weight ?? mention.confidence;
}

function computeWeight(
  mentions: readonly RelationshipEvidence[],
  uniqueEvidenceCount: number,
  mode: RelationshipWeightMode,
  maxWeight: number,
): number {
  switch (mode) {
    case 'unique-evidence-count':
      return Math.min(maxWeight, uniqueEvidenceCount);
    case 'max-mention-weight':
      return Math.min(
        maxWeight,
        mentions.reduce(
          (max, mention) => Math.max(max, mentionWeight(mention)),
          0,
        ),
      );
    case 'sum-mention-weight-capped':
      return Math.min(
        maxWeight,
        mentions.reduce((sum, mention) => sum + mentionWeight(mention), 0),
      );
    default: {
      const _exhaustive: never = mode;
      return _exhaustive;
    }
  }
}

export function maxSimilarityForMentions(
  mentions: readonly Pick<RelationshipEvidence, 'similarity'>[],
): number | undefined {
  const values = mentions
    .map((mention) => mention.similarity)
    .filter((value): value is number => value !== undefined);
  if (values.length === 0) {
    return undefined;
  }
  return Math.max(...values);
}

export interface AggregatedRelationshipMetrics {
  readonly confidence: number;
  readonly weight: number;
  readonly similarity: number | undefined;
  readonly uniqueEvidenceCount: number;
}

export function aggregateRelationshipMetrics(
  mentions: readonly RelationshipMention[],
  config: RelationshipEngineConfig = {},
): AggregatedRelationshipMetrics {
  return aggregateEvidenceMetrics(
    mentions.map((mention) => ({
      fingerprint: provenanceFingerprintFromMention(mention),
      confidence: mention.confidence,
      weight: mention.weight,
      similarity: mention.similarity,
    })),
    config,
  );
}

/** Igual que {@link aggregateRelationshipMetrics}, a partir de evidencia ya guardada. */
export function aggregateProvenanceMetrics(
  provenance: readonly Provenance[],
  config: RelationshipEngineConfig = {},
): AggregatedRelationshipMetrics {
  return aggregateEvidenceMetrics(
    provenance.map(evidenceFromProvenance),
    config,
  );
}

export function evidenceFromProvenance(item: Provenance): RelationshipEvidence {
  return {
    fingerprint: provenanceFingerprint(item),
    confidence: item.confidence ?? 1,
  };
}

/** La misma evidencia cuenta una sola vez, con su confianza más alta. */
export function aggregateEvidenceMetrics(
  evidence: readonly RelationshipEvidence[],
  config: RelationshipEngineConfig = {},
): AggregatedRelationshipMetrics {
  const confidenceAggregation: ConfidenceAggregationStrategy =
    config.confidenceAggregation ??
    DEFAULT_RELATIONSHIP_ENGINE_CONFIG.confidenceAggregation;
  const weightMode: RelationshipWeightMode =
    config.weightMode ?? DEFAULT_RELATIONSHIP_ENGINE_CONFIG.weightMode;
  const maxWeight =
    config.maxWeight ?? DEFAULT_RELATIONSHIP_ENGINE_CONFIG.maxWeight;
  const cap =
    config.maxAggregatedConfidence ??
    DEFAULT_RELATIONSHIP_ENGINE_CONFIG.maxAggregatedConfidence;

  const byFingerprint = new Map<string, RelationshipEvidence>();
  for (const item of evidence) {
    const current = byFingerprint.get(item.fingerprint);
    if (current === undefined || item.confidence > current.confidence) {
      byFingerprint.set(item.fingerprint, item);
    }
  }
  const uniqueMentions = [...byFingerprint.values()];

  const confidence = aggregateConfidence(
    uniqueMentions.map((mention) => mention.confidence),
    confidenceAggregation,
    cap,
  );
  const weight = computeWeight(
    uniqueMentions,
    uniqueMentions.length,
    weightMode,
    maxWeight,
  );
  return {
    confidence,
    weight,
    similarity: maxSimilarityForMentions(uniqueMentions),
    uniqueEvidenceCount: uniqueMentions.length,
  };
}
