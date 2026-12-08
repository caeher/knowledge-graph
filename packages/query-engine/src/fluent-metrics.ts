import {
  assertGraphSizeWithinLimit,
  isAnalyticsAlgorithm,
  KnowledgeGraphConfigurationError,
  type AnalyticsAlgorithm,
  type AnalyticsProvider,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import type {
  GraphEdge,
  GraphNode,
  JsonObject,
  JsonValue,
} from '@caeher/knowledge-graph-graph-model';

import { assertNotCancelled } from './assert-not-cancelled.js';
import type { GraphQuerySource } from './graph-query-source.js';
import { listAllSourceNodes } from './text-search-sync.js';
import type {
  GraphFluentOrderBy,
  GraphFluentOrderField,
} from './fluent-query-types.js';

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
  if (
    analytics === null ||
    typeof analytics !== 'object' ||
    Array.isArray(analytics)
  ) {
    return undefined;
  }
  const annotation: JsonValue | undefined = (analytics as JsonObject)[metric];
  const value =
    annotation !== null &&
    typeof annotation === 'object' &&
    !Array.isArray(annotation)
      ? (annotation as JsonObject)['value']
      : annotation;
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

const EDGE_BATCH = 500;

async function loadWholeGraph(source: GraphQuerySource): Promise<{
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
}> {
  const nodes = await listAllSourceNodes(source);
  const edges = new Map<string, GraphEdge>();
  for (let index = 0; index < nodes.length; index += EDGE_BATCH) {
    assertNotCancelled(source.signal);
    const result = await source.getNeighbors({
      nodeIds: nodes.slice(index, index + EDGE_BATCH).map((node) => node.id),
      direction: 'out',
      includeNodes: false,
    });
    for (const edge of result.edges) {
      edges.set(edge.id, edge);
    }
    assertGraphSizeWithinLimit(
      'This graph query',
      nodes.length + edges.size,
      source.maxElements ?? Number.POSITIVE_INFINITY,
    );
  }
  return { nodes, edges: [...edges.values()] };
}

/**
 * Valor de cada métrica para `nodes`: el ya anotado o, si falta en alguno, el que
 * calcule el provider. La centralidad se mide siempre sobre el grafo completo; en
 * el subconjunto consultado significaría otra cosa.
 */
export async function resolveMetricScores(
  source: GraphQuerySource,
  nodes: readonly GraphNode[],
  algorithms: readonly AnalyticsAlgorithm[],
  analytics: AnalyticsProvider | undefined,
  analyticsCtx: ProcessingContext | undefined,
): Promise<ReadonlyMap<AnalyticsAlgorithm, ReadonlyMap<string, number>>> {
  const scores = new Map<AnalyticsAlgorithm, ReadonlyMap<string, number>>();
  if (nodes.length === 0) {
    return scores;
  }
  const pending: AnalyticsAlgorithm[] = [];
  for (const algorithm of algorithms) {
    const stored = new Map<string, number>();
    for (const node of nodes) {
      const value = metadataMetric(node, algorithm);
      if (value !== undefined) {
        stored.set(node.id, value);
      }
    }
    if (stored.size === nodes.length) {
      scores.set(algorithm, stored);
    } else {
      pending.push(algorithm);
    }
  }
  const [first] = pending;
  if (first === undefined) {
    return scores;
  }
  if (
    analytics === undefined ||
    analyticsCtx === undefined ||
    source.listNodes === undefined
  ) {
    throw uncalculated(first);
  }
  for (const algorithm of pending) {
    if (
      !isAnalyticsAlgorithm(algorithm) ||
      !analytics.capabilities.includes(algorithm)
    ) {
      throw uncalculated(String(algorithm));
    }
  }
  const graph = await loadWholeGraph(source);
  const result = await analytics.run(
    {
      nodes: graph.nodes.map((node) => ({ id: node.id })),
      edges: graph.edges.map((edge) => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        type: edge.type,
        directed: edge.directed,
        weight: edge.weight,
      })),
      metrics: pending.map((algorithm) => ({ algorithm })),
    },
    analyticsCtx,
  );
  for (const algorithm of pending) {
    scores.set(
      algorithm,
      new Map(
        result.nodeAnnotations
          .filter((annotation) => annotation.metric === algorithm)
          .map((annotation) => [annotation.nodeId, annotation.value]),
      ),
    );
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
