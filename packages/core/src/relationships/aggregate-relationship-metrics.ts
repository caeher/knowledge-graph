import type { RelationshipMention } from '@knowledge-graph/contracts';
import {
  DEFAULT_RELATIONSHIP_ENGINE_CONFIG,
  type ConfidenceAggregationStrategy,
  type RelationshipEngineConfig,
  type RelationshipWeightMode,
} from './relationship-engine-types.js';
import { provenanceFingerprintFromMention } from './provenance-fingerprint.js';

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

function mentionWeight(mention: RelationshipMention): number {
  return mention.weight ?? mention.confidence;
}

function computeWeight(
  mentions: readonly RelationshipMention[],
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
        mentions.reduce((max, mention) => Math.max(max, mentionWeight(mention)), 0),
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
  mentions: readonly RelationshipMention[],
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
  const confidenceAggregation: ConfidenceAggregationStrategy =
    config.confidenceAggregation ??
    DEFAULT_RELATIONSHIP_ENGINE_CONFIG.confidenceAggregation;
  const weightMode: RelationshipWeightMode =
    config.weightMode ?? DEFAULT_RELATIONSHIP_ENGINE_CONFIG.weightMode;
  const maxWeight = config.maxWeight ?? DEFAULT_RELATIONSHIP_ENGINE_CONFIG.maxWeight;
  const cap =
    config.maxAggregatedConfidence ??
    DEFAULT_RELATIONSHIP_ENGINE_CONFIG.maxAggregatedConfidence;

  const seen = new Set<string>();
  const uniqueMentions: RelationshipMention[] = [];
  for (const mention of mentions) {
    const fingerprint = provenanceFingerprintFromMention(mention);
    if (seen.has(fingerprint)) {
      continue;
    }
    seen.add(fingerprint);
    uniqueMentions.push(mention);
  }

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