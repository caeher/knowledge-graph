import type { GraphEdge } from '@caeher/knowledge-graph-graph-model';

import { isProtectedRelationship } from './is-protected-relationship.js';
import type { RelationshipThresholdRule } from './relationship-engine-types.js';

export interface RelationshipThresholdContext {
  readonly similarity?: number | undefined;
}

function ruleMatches(
  edge: GraphEdge,
  rule: RelationshipThresholdRule,
  context: RelationshipThresholdContext,
): boolean {
  if (
    rule.relationshipTypes !== undefined &&
    !rule.relationshipTypes.includes(edge.type)
  ) {
    return false;
  }
  if (rule.origins !== undefined) {
    const origins = new Set(edge.provenance.map((item) => item.origin));
    const matches = rule.origins.some((origin) => origins.has(origin));
    if (!matches) {
      return false;
    }
  }
  if (rule.providers !== undefined) {
    const providers = new Set(
      edge.provenance
        .map((item) => item.provider)
        .filter((value): value is string => value !== undefined),
    );
    const matches = rule.providers.some((provider) => providers.has(provider));
    if (!matches) {
      return false;
    }
  }
  void context;
  return true;
}

function passesRule(
  edge: GraphEdge,
  rule: RelationshipThresholdRule,
  context: RelationshipThresholdContext,
): boolean {
  if (
    rule.minConfidence !== undefined &&
    edge.confidence < rule.minConfidence
  ) {
    return false;
  }
  if (rule.minWeight !== undefined && edge.weight < rule.minWeight) {
    return false;
  }
  if (rule.minSimilarity !== undefined) {
    const similarity = context.similarity ?? 0;
    if (similarity < rule.minSimilarity) {
      return false;
    }
  }
  return true;
}

export function passesRelationshipThresholds(
  edge: GraphEdge,
  rules: readonly RelationshipThresholdRule[],
  defaultRule: RelationshipThresholdRule | undefined,
  context: RelationshipThresholdContext,
): boolean {
  if (isProtectedRelationship(edge)) {
    return true;
  }
  const applicable = rules.filter((rule) => ruleMatches(edge, rule, context));
  if (applicable.length === 0) {
    if (defaultRule === undefined) {
      return true;
    }
    return passesRule(edge, defaultRule, context);
  }
  return applicable.every((rule) => passesRule(edge, rule, context));
}
