import {
  compareIds,
  KnowledgeGraphValidationError,
  isCommunityDetectionAlgorithm,
  isCommunityQualityFunction,
  type CommunityDetectInput,
  type CommunityDetectionAlgorithm,
  type CommunityDetectionOptions,
  type CommunityDetectionResult,
  type DetectedCommunity,
} from '@caeher/knowledge-graph-contracts';
import type {
  JsonObject,
  JsonValue,
} from '@caeher/knowledge-graph-graph-model';

import { connectedComponents } from './algorithms/connected-components.js';
import {
  DEFAULT_GIRVAN_NEWMAN_MAX_NODES,
  girvanNewman,
} from './algorithms/girvan-newman.js';
import { labelPropagation } from './algorithms/label-propagation.js';
import { leiden } from './algorithms/leiden.js';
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
  if (
    options?.qualityFunction !== undefined &&
    !isCommunityQualityFunction(options.qualityFunction)
  ) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'options.qualityFunction',
        reason: `Unknown quality function "${String(options.qualityFunction)}".`,
      },
    ]);
  }
  if (
    options?.maxCommunities !== undefined &&
    (!Number.isInteger(options.maxCommunities) || options.maxCommunities < 1)
  ) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'options.maxCommunities',
        reason: 'maxCommunities must be a positive integer.',
      },
    ]);
  }
  if (
    options?.maxNodes !== undefined &&
    (!Number.isInteger(options.maxNodes) || options.maxNodes < 1)
  ) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'options.maxNodes',
        reason: 'maxNodes must be a positive integer.',
      },
    ]);
  }
  if (algorithm === 'girvan-newman' && options?.maxCommunities === undefined) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'options.maxCommunities',
        reason:
          'girvan-newman requires a positive integer maxCommunities size limit.',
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
    qualityFunction: options?.qualityFunction ?? 'modularity',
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
    case 'leiden':
      parameters['resolution'] = options.resolution ?? DEFAULT_RESOLUTION;
      parameters['maxIterations'] =
        options.maxIterations ?? DEFAULT_MAX_ITERATIONS;
      parameters['qualityFunction'] = options.qualityFunction ?? 'modularity';
      break;
    case 'label-propagation':
      parameters['maxIterations'] =
        options.maxIterations ?? DEFAULT_MAX_ITERATIONS;
      break;
    case 'connected-components':
      parameters['componentMode'] = options.componentMode ?? 'weak';
      break;
    case 'girvan-newman':
      parameters['maxNodes'] =
        options.maxNodes ?? DEFAULT_GIRVAN_NEWMAN_MAX_NODES;
      if (options.maxCommunities !== undefined) {
        parameters['maxCommunities'] = options.maxCommunities;
      }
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
    const memberNodeIds = [...members].sort((a, b) => compareIds(a, b));
    communities.push({
      id: await deriveCommunityId(memberNodeIds, algorithm, seed),
      memberNodeIds,
      level: 0,
      metrics: { size: memberNodeIds.length },
    });
  }

  return communities.sort((left, right) =>
    compareIds(left.memberNodeIds[0] ?? '', right.memberNodeIds[0] ?? ''),
  );
}

async function communitiesFromHierarchy(
  hierarchy: readonly Map<string, number>[],
  nodeIds: readonly string[],
  algorithm: CommunityDetectionAlgorithm,
  seed: number,
): Promise<readonly DetectedCommunity[]> {
  if (hierarchy.length === 0) {
    return [];
  }
  const byLevel: DetectedCommunity[][] = [];
  for (const [level, labels] of hierarchy.entries()) {
    const communities = await communitiesFromLabels(
      labels,
      nodeIds,
      algorithm,
      seed + level,
    );
    byLevel.push(
      communities.map((community) => ({
        ...community,
        level,
      })),
    );
  }
  for (let level = 0; level < byLevel.length - 1; level += 1) {
    const parents = byLevel[level + 1]!;
    const parentByMember = new Map<string, string>();
    for (const parent of parents) {
      for (const member of parent.memberNodeIds) {
        parentByMember.set(member, parent.id);
      }
    }
    byLevel[level] = byLevel[level]!.map((community) => {
      const parentId = parentByMember.get(community.memberNodeIds[0] ?? '');
      if (parentId === undefined) {
        return community;
      }
      return { ...community, parentId };
    });
  }
  return byLevel.flat();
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
    // Solo las componentes fuertes usan la dirección; los demás algoritmos
    // agrupan por afinidad y suman ambos sentidos.
    algorithm === 'connected-components'
      ? options
      : { ...options, directed: false },
  );
  const graphFingerprint =
    input.graphFingerprint ??
    (await computeCommunityGraphFingerprint(nodeSnapshot, edgeSnapshot));

  let labels: Map<string, number>;
  let modularity: number | undefined;
  let hierarchy: readonly Map<string, number>[] | undefined;
  switch (algorithm) {
    case 'louvain': {
      const result = louvain(graph, options);
      labels = result.labels;
      modularity = result.modularity;
      break;
    }
    case 'leiden': {
      const result = leiden(graph, options);
      labels = result.labels;
      modularity = result.modularity;
      hierarchy = result.hierarchy;
      break;
    }
    case 'label-propagation':
      labels = labelPropagation(graph, options);
      break;
    case 'connected-components':
      labels = connectedComponents(graph, options);
      break;
    case 'girvan-newman':
      labels = girvanNewman(graph, options);
      break;
    default: {
      const _exhaustive: never = algorithm;
      return _exhaustive;
    }
  }

  const communities =
    hierarchy === undefined
      ? await communitiesFromLabels(labels, graph.nodeIds, algorithm, seed)
      : await communitiesFromHierarchy(
          hierarchy,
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
