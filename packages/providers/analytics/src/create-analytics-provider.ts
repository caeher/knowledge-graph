import type {
  AnalyticsProvider,
  AnalyticsRunInput,
  AnalyticsRunOptions,
  AnalyticsRunResult,
  ProcessingContext,
} from '@knowledge-graph/contracts';

import {
  buildAnalyticsGraph,
  freezeEdgeSnapshot,
  freezeNodeSnapshot,
} from './analytics-graph.js';
import { computeAnalyticsGraphFingerprint } from './graph-fingerprint.js';
import { runAnalyticsMetric } from './run-analytics-metric.js';

export interface CreateAnalyticsProviderOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
}

export function createAnalyticsProvider(
  options: CreateAnalyticsProviderOptions = {},
): AnalyticsProvider {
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
      _ctx: ProcessingContext,
      runOptions?: AnalyticsRunOptions | undefined,
    ): Promise<AnalyticsRunResult> {
      void _ctx;
      const nodeSnapshot = freezeNodeSnapshot(input.nodes);
      const edgeSnapshot = freezeEdgeSnapshot(input.edges);
      const graphFingerprint =
        input.graphFingerprint ??
        (await computeAnalyticsGraphFingerprint(
          nodeSnapshot,
          edgeSnapshot,
        ));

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
  };
}