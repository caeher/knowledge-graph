import type {
  AnalyticsAlgorithmOptions,
  AnalyticsGraphEdge,
  AnalyticsGraphNode,
} from '@caeher/knowledge-graph-contracts';

import { snapshotAnalyticsGraph } from './analytics-graph.js';
import { analyzeNeighborhoodFromGraph } from './algorithms/neighborhood.js';
import {
  predictLinksFromGraph,
  resolveLinkPredictionMethods,
} from './algorithms/link-prediction.js';
import { computeStructuralMetricsFromGraph } from './algorithms/structural-metrics.js';
import { yenKShortestPaths } from './algorithms/weighted-paths.js';
import { resolvePathCost } from './path-cost.js';
import type {
  LinkPredictionRequest,
  LinkSuggestion,
  NeighborhoodAnalysis,
  NeighborhoodRequest,
  StructuralMetrics,
  WeightedPath,
  WeightedPathRequest,
} from './structural-types.js';

export function computeStructuralMetrics(
  nodes: readonly AnalyticsGraphNode[],
  edges: readonly AnalyticsGraphEdge[],
  options: AnalyticsAlgorithmOptions = {},
): StructuralMetrics {
  return computeStructuralMetricsFromGraph(
    snapshotAnalyticsGraph(nodes, edges, options),
  );
}

export function findWeightedPaths(
  nodes: readonly AnalyticsGraphNode[],
  edges: readonly AnalyticsGraphEdge[],
  options: WeightedPathRequest,
): readonly WeightedPath[] {
  const graph = snapshotAnalyticsGraph(nodes, edges, options);
  const k = options.k ?? 1;
  return yenKShortestPaths(
    graph,
    options.source,
    options.target,
    k,
    resolvePathCost(options.cost),
  );
}

export function predictLinks(
  nodes: readonly AnalyticsGraphNode[],
  edges: readonly AnalyticsGraphEdge[],
  options: LinkPredictionRequest = {},
): readonly LinkSuggestion[] {
  const graph = snapshotAnalyticsGraph(nodes, edges, options);
  const methods = resolveLinkPredictionMethods(options.method, options.methods);
  return predictLinksFromGraph(
    graph,
    methods,
    options.hops ?? 2,
    options.limit,
  );
}

export function analyzeNeighborhood(
  nodes: readonly AnalyticsGraphNode[],
  edges: readonly AnalyticsGraphEdge[],
  options: NeighborhoodRequest,
): NeighborhoodAnalysis | undefined {
  const graph = snapshotAnalyticsGraph(nodes, edges, options);
  return analyzeNeighborhoodFromGraph(graph, options.nodeId, options.hops ?? 1);
}
