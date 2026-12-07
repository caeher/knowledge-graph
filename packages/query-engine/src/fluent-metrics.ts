import {
  isAnalyticsAlgorithm,
  KnowledgeGraphConfigurationError,
  type AnalyticsAlgorithm,
  type AnalyticsProvider,
  type ProcessingContext,
} from '@knowledge-graph/contracts';
import type { GraphEdge, GraphNode, JsonValue } from '@knowledge-graph/graph-model';

import type { GraphFluentOrderBy, GraphFluentOrderField } from './fluent-query-types.js';

export interface GraphFluentMetricFilter {
  readonly metric: AnalyticsAlgorithm;
  readonly min?: number | undefined;
  readonly max?: number | undefined;
}

export function isMetricOrderField(
  field: GraphFluentOrderField,
): field is { readonly metric: AnalyticsAlgorithm } {
  return typeof field === 'object' && 'metric' in field;
}

function metadataMetric(
  node: GraphNode,
  metric: AnalyticsAlgorithm,
): number | undefined {
  const analytics = node.metadata['analytics'];
  if (analytics === null || typeof analytics !== 'object' || Array.isArray(analytics)) {
    return undefined;
  }
  const value: JsonValue | undefined = analytics[metric];
  return typeof value === 'number' ? value : undefined;
}

function uncalculated(metric: string): KnowledgeGraphConfigurationError {
  return new KnowledgeGraphConfigurationError(
    `Metric "${metric}" has not been calculated.`,
    { context: { metric } },
  );
}

export function metricsNeeded(
  orderBy: readonly GraphFluentOrderBy[] | undefined,
  metricFilter: GraphFluentMetricFilter | undefined,
): AnalyticsAlgorithm[] {
  const needed: AnalyticsAlgorithm[] = [];
  for (const order of orderBy ?? []) {
    if (isMetricOrderField(order.field)) {
      needed.push(order.field.metric);
    }
  }
  if (metricFilter !== undefined) {
    needed.push(metricFilter.metric);
  }
  return [...new Set(needed)];
}

export async function resolveMetricScores(
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
  algorithms: readonly AnalyticsAlgorithm[],
  analytics: AnalyticsProvider | undefined,
  analyticsCtx: ProcessingContext | undefined,
): Promise<ReadonlyMap<AnalyticsAlgorithm, ReadonlyMap<string, number>>> {
  const scores = new Map<AnalyticsAlgorithm, Map<string, number>>();
  for (const algorithm of algorithms) {
    if (!isAnalyticsAlgorithm(algorithm)) {
      throw uncalculated(String(algorithm));
    }
    const fromMetadata = new Map<string, number>();
    let missing = false;
    for (const node of nodes) {
      const value = metadataMetric(node, algorithm);
      if (value === undefined) {
        missing = true;
        break;
      }
      fromMetadata.set(node.id, value);
    }
    if (!missing && nodes.length > 0) {
      scores.set(algorithm, fromMetadata);
      continue;
    }
    if (analytics === undefined || analyticsCtx === undefined) {
      throw uncalculated(algorithm);
    }
    if (!analytics.capabilities.includes(algorithm)) {
      throw uncalculated(algorithm);
    }
    const result = await analytics.run(
      {
        nodes: nodes.map((node) => ({ id: node.id })),
        edges: edges.map((edge) => ({
          source: edge.source,
          target: edge.target,
          type: edge.type,
          weight: edge.weight,
        })),
        metrics: [{ algorithm }],
      },
      analyticsCtx,
    );
    const values = new Map<string, number>();
    for (const annotation of result.nodeAnnotations) {
      if (annotation.metric === algorithm) {
        values.set(annotation.nodeId, annotation.value);
      }
    }
    for (const node of nodes) {
      if (!values.has(node.id)) {
        throw uncalculated(algorithm);
      }
    }
    scores.set(algorithm, values);
  }
  return scores;
}

export function nodePassesMetricFilter(
  node: GraphNode,
  filter: GraphFluentMetricFilter | undefined,
  scores: ReadonlyMap<AnalyticsAlgorithm, ReadonlyMap<string, number>>,
): boolean {
  if (filter === undefined) {
    return true;
  }
  const value = scores.get(filter.metric)?.get(node.id);
  if (value === undefined) {
    throw uncalculated(filter.metric);
  }
  if (filter.min !== undefined && value < filter.min) {
    return false;
  }
  if (filter.max !== undefined && value > filter.max) {
    return false;
  }
  return true;
}
