import {
  assertNotCancelled,
  type AnalyticsAlgorithmOptions,
  type AnalyticsGraphEdge,
  type AnalyticsGraphNode,
  type AnalyticsProvider,
  type AnalyticsRunInput,
  type AnalyticsRunOptions,
  type AnalyticsRunResult,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';

import {
  buildAnalyticsGraph,
  freezeEdgeSnapshot,
  freezeNodeSnapshot,
} from './analytics-graph.js';
import { computeAnalyticsGraphFingerprint } from './graph-fingerprint.js';
import { runAnalyticsMetric } from './run-analytics-metric.js';
import {
  analyzeNeighborhood,
  computeStructuralMetrics,
  findWeightedPaths,
  predictLinks,
} from './structural-api.js';
import type {
  LinkPredictionRequest,
  LinkSuggestion,
  NeighborhoodAnalysis,
  NeighborhoodRequest,
  StructuralMetrics,
  WeightedPath,
  WeightedPathRequest,
} from './structural-types.js';

export interface CreateAnalyticsProviderOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
}

export interface BuiltinAnalyticsProvider extends AnalyticsProvider {
  computeStructuralMetrics(
    nodes: readonly AnalyticsGraphNode[],
    edges: readonly AnalyticsGraphEdge[],
    options?: AnalyticsAlgorithmOptions,
  ): StructuralMetrics;
  findWeightedPaths(
    nodes: readonly AnalyticsGraphNode[],
    edges: readonly AnalyticsGraphEdge[],
    options: WeightedPathRequest,
  ): readonly WeightedPath[];
  predictLinks(
    nodes: readonly AnalyticsGraphNode[],
    edges: readonly AnalyticsGraphEdge[],
    options?: LinkPredictionRequest,
  ): readonly LinkSuggestion[];
  analyzeNeighborhood(
    nodes: readonly AnalyticsGraphNode[],
    edges: readonly AnalyticsGraphEdge[],
    options: NeighborhoodRequest,
  ): NeighborhoodAnalysis | undefined;
}

export function createAnalyticsProvider(
  options: CreateAnalyticsProviderOptions = {},
): BuiltinAnalyticsProvider {
  const name = options.name ?? 'builtin';
  const version = options.version ?? '1.0.0';

  return {
    name,
    version,
    kind: 'analytics',
    capabilities: [
      'degree',
      'pagerank',
      'betweenness',
      'betweenness-sampling',
      'closeness',
      'eigenvector',
    ],
    execution: 'local',
    async run(
      input: AnalyticsRunInput,
      ctx: ProcessingContext,
      runOptions?: AnalyticsRunOptions | undefined,
    ): Promise<AnalyticsRunResult> {
      assertNotCancelled(ctx);
      const nodeSnapshot = freezeNodeSnapshot(input.nodes);
      const edgeSnapshot = freezeEdgeSnapshot(input.edges);
      const graphFingerprint =
        input.graphFingerprint ??
        (await computeAnalyticsGraphFingerprint(nodeSnapshot, edgeSnapshot));

      const nodeAnnotations = [];
      for (const metric of input.metrics) {
        const graph = buildAnalyticsGraph(
          nodeSnapshot,
          edgeSnapshot,
          metric.options,
        );
        const result = runAnalyticsMetric(
          graph,
          metric,
          graphFingerprint,
          runOptions?.algorithmVersion,
        );
        nodeAnnotations.push(...result.annotations);
      }

      return {
        graphFingerprint,
        nodeAnnotations,
        edgeAnnotations: [],
        globalAnnotations: [],
      };
    },
    computeStructuralMetrics,
    findWeightedPaths,
    predictLinks,
    analyzeNeighborhood,
  };
}
