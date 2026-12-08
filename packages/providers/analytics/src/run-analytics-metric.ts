import type {
  AnalyticsAlgorithm,
  AnalyticsAlgorithmOptions,
  AnalyticsMetricRequest,
  AnalyticsNodeAnnotation,
} from '@caeher/knowledge-graph-contracts';
import type {
  JsonObject,
  JsonValue,
} from '@caeher/knowledge-graph-graph-model';

import type { BuiltAnalyticsGraph } from './analytics-graph.js';
import {
  betweennessCentrality,
  betweennessSamplingCentrality,
} from './algorithms/betweenness.js';
import { closenessCentrality } from './algorithms/closeness.js';
import { degreeCentrality } from './algorithms/degree.js';
import { eigenvectorCentrality } from './algorithms/eigenvector.js';
import { pageRankCentrality } from './algorithms/pagerank.js';

const DEFAULT_ALGORITHM_VERSION = '2';

function optionsToParameters(
  options: AnalyticsAlgorithmOptions | undefined,
): JsonObject {
  if (options === undefined) {
    return {};
  }
  const parameters: Record<string, JsonValue> = {};
  if (options.relationshipTypes !== undefined) {
    parameters['relationshipTypes'] = [...options.relationshipTypes];
  }
  if (options.directed !== undefined) {
    parameters['directed'] = options.directed;
  }
  if (options.useWeight !== undefined) {
    parameters['useWeight'] = options.useWeight;
  }
  if (options.damping !== undefined) {
    parameters['damping'] = options.damping;
  }
  if (options.maxIterations !== undefined) {
    parameters['maxIterations'] = options.maxIterations;
  }
  if (options.tolerance !== undefined) {
    parameters['tolerance'] = options.tolerance;
  }
  if (options.sampleSize !== undefined) {
    parameters['sampleSize'] = options.sampleSize;
  }
  if (options.seed !== undefined) {
    parameters['seed'] = options.seed;
  }
  return parameters as JsonObject;
}

export interface MetricRunResult {
  readonly annotations: readonly AnalyticsNodeAnnotation[];
  readonly converged?: boolean | undefined;
}

function mapNodeValues(
  algorithm: AnalyticsAlgorithm,
  graphFingerprint: string,
  algorithmVersion: string,
  metric: AnalyticsMetricRequest,
  values: ReadonlyMap<string, number>,
  converged?: boolean | undefined,
): MetricRunResult {
  const parameters = optionsToParameters(metric.options);
  const annotations = [...values.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([nodeId, value]) => ({
      nodeId,
      metric: algorithm,
      value,
      algorithmVersion,
      parameters,
      graphFingerprint,
      ...(converged === undefined ? {} : { converged }),
    }));
  return { annotations, converged };
}

export function runAnalyticsMetric(
  graph: BuiltAnalyticsGraph,
  metric: AnalyticsMetricRequest,
  graphFingerprint: string,
  algorithmVersion: string = DEFAULT_ALGORITHM_VERSION,
): MetricRunResult {
  const options = metric.options ?? {};
  switch (metric.algorithm) {
    case 'degree':
      return mapNodeValues(
        metric.algorithm,
        graphFingerprint,
        algorithmVersion,
        metric,
        degreeCentrality(graph),
      );
    case 'pagerank': {
      const result = pageRankCentrality(graph, options);
      return mapNodeValues(
        metric.algorithm,
        graphFingerprint,
        algorithmVersion,
        metric,
        result.values,
        result.converged,
      );
    }
    case 'closeness':
      return mapNodeValues(
        metric.algorithm,
        graphFingerprint,
        algorithmVersion,
        metric,
        closenessCentrality(graph),
      );
    case 'betweenness':
      return mapNodeValues(
        metric.algorithm,
        graphFingerprint,
        algorithmVersion,
        metric,
        betweennessCentrality(graph),
      );
    case 'betweenness-sampling':
      return mapNodeValues(
        metric.algorithm,
        graphFingerprint,
        algorithmVersion,
        metric,
        betweennessSamplingCentrality(graph, options),
      );
    case 'eigenvector': {
      const result = eigenvectorCentrality(graph, options);
      return mapNodeValues(
        metric.algorithm,
        graphFingerprint,
        algorithmVersion,
        metric,
        result.values,
        result.converged,
      );
    }
    default: {
      const _exhaustive: never = metric.algorithm;
      return _exhaustive;
    }
  }
}
