import {
  KnowledgeGraphValidationError,
  isCommunityDetectionAlgorithm,
  type CommunityDetectInput,
  type CommunityDetectionAlgorithm,
  type CommunityDetectionOptions,
  type CommunityDetectionResult,
  type DetectedCommunity,
} from '@knowledge-graph/contracts';
import type { JsonObject, JsonValue } from '@knowledge-graph/graph-model';

import { connectedComponents } from './algorithms/connected-components.js';
import { labelPropagation } from './algorithms/label-propagation.js';
import { louvain } from './algorithms/louvain.js';
import { deriveCommunityId } from './community-id.js';
import { computeCommunityGraphFingerprint } from './community-fingerprint.js';
import {
  buildWeightedCommunityGraph,
  freezeEdgeSnapshot,
  freezeNodeSnapshot,
} from './community-graph.js';

const DEFAULT_ALGORITHM: CommunityDetectionAlgorithm = 'louvain';
const DEFAULT_SEED = 1;
const DEFAULT_RESOLUTION = 1;
const DEFAULT_MAX_ITERATIONS = 100;

function resolvedOptions(
  options: CommunityDetectionOptions | undefined,
): CommunityDetectionOptions {
  const algorithm = options?.algorithm ?? DEFAULT_ALGORITHM;
  if (!isCommunityDetectionAlgorithm(algorithm)) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'options.algorithm',
        reason: `Unknown community detection algorithm "${String(algorithm)}".`,
      },
    ]);
  }
  if (
    options?.resolution !== undefined &&
    (!Number.isFinite(options.resolution) || options.resolution <= 0)
  ) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'options.resolution',
        reason: 'resolution must be a positive finite number.',
      },
    ]);
  }
  if (
    options?.maxIterations !== undefined &&
    (!Number.isInteger(options.maxIterations) || options.maxIterations < 1)
  ) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'options.maxIterations',
        reason: 'maxIterations must be a positive integer.',
      },
    ]);
  }
  return {
    ...options,
    algorithm,
    seed: options?.seed ?? DEFAULT_SEED,
    directed: options?.directed ?? false,
    useWeight: options?.useWeight ?? true,
    resolution: options?.resolution ?? DEFAULT_RESOLUTION,
    maxIterations: options?.maxIterations ?? DEFAULT_MAX_ITERATIONS,
    componentMode: options?.componentMode ?? 'weak',
  };
}

function parametersFromOptions(options: CommunityDetectionOptions): JsonObject {
  const parameters: Record<string, JsonValue> = {
    algorithm: options.algorithm ?? DEFAULT_ALGORITHM,
    seed: options.seed ?? DEFAULT_SEED,
    directed: options.directed ?? false,
    useWeight: options.useWeight ?? true,
  };
  const algorithm = options.algorithm ?? DEFAULT_ALGORITHM;
  switch (algorithm) {
    case 'louvain':
      parameters['resolution'] = options.resolution ?? DEFAULT_RESOLUTION;
      parameters['maxIterations'] =
        options.maxIterations ?? DEFAULT_MAX_ITERATIONS;
      break;
    case 'label-propagation':
      parameters['maxIterations'] =
        options.maxIterations ?? DEFAULT_MAX_ITERATIONS;
      break;
    case 'connected-components':
      parameters['componentMode'] = options.componentMode ?? 'weak';
      break;
    default: {
      const _exhaustive: never = algorithm;
      return _exhaustive;
    }
  }
  if (options.relationshipTypes !== undefined) {
    parameters['relationshipTypes'] = [...options.relationshipTypes];
  }
  return parameters;
}

async function communitiesFromLabels(
  labels: Map<string, number>,
  nodeIds: readonly string[],
  algorithm: CommunityDetectionAlgorithm,
  seed: number,
): Promise<readonly DetectedCommunity[]> {
  const grouped = new Map<number, string[]>();
  for (const nodeId of nodeIds) {
    const label = labels.get(nodeId);
    if (label === undefined) {
      continue;
    }
    const members = grouped.get(label);
    if (members === undefined) {
      grouped.set(label, [nodeId]);
    } else {
      members.push(nodeId);
    }
  }

  const communities: DetectedCommunity[] = [];
  for (const members of grouped.values()) {
    const memberNodeIds = [...members].sort((a, b) => a.localeCompare(b));
    communities.push({
      id: await deriveCommunityId(memberNodeIds, algorithm, seed),
      memberNodeIds,
      level: 0,
      metrics: { size: memberNodeIds.length },
    });
  }

  return communities.sort((left, right) =>
    (left.memberNodeIds[0] ?? '').localeCompare(right.memberNodeIds[0] ?? ''),
  );
}

export async function runCommunityDetection(
  input: CommunityDetectInput,
): Promise<CommunityDetectionResult> {
  const nodeSnapshot = freezeNodeSnapshot(input.nodes);
  const edgeSnapshot = freezeEdgeSnapshot(input.edges);
  const options = resolvedOptions(input.options);
  const algorithm = options.algorithm ?? DEFAULT_ALGORITHM;
  const seed = options.seed ?? DEFAULT_SEED;
  const graph = buildWeightedCommunityGraph(
    nodeSnapshot,
    edgeSnapshot,
    options,
  );
  const graphFingerprint =
    input.graphFingerprint ??
    (await computeCommunityGraphFingerprint(nodeSnapshot, edgeSnapshot));

  let labels: Map<string, number>;
  let modularity: number | undefined;
  switch (algorithm) {
    case 'louvain': {
      const result = louvain(graph, options);
      labels = result.labels;
      modularity = result.modularity;
      break;
    }
    case 'label-propagation':
      labels = labelPropagation(graph, options);
      break;
    case 'connected-components':
      labels = connectedComponents(graph, options);
      break;
    default: {
      const _exhaustive: never = algorithm;
      return _exhaustive;
    }
  }

  const communities = await communitiesFromLabels(
    labels,
    graph.nodeIds,
    algorithm,
    seed,
  );

  return {
    algorithm,
    parameters: parametersFromOptions(options),
    graphFingerprint,
    ...(modularity === undefined ? {} : { modularity }),
    communities,
  };
}
