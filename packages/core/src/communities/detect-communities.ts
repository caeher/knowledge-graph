import {
  type CommunityDetectionOptions,
  type CommunityDetectionResult,
  type CommunityGraphEdge,
  type CommunityGraphNode,
  type CommunityProvider,
  type DetectedCommunity,
  type GraphStoragePage,
  type GraphStorageProvider,
  type KnowledgeGraphLimits,
  type LlmProvider,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import type { EventBus } from '@caeher/knowledge-graph-event-system';
import {
  normalizeCommunityInput,
  type Community,
  type CommunityInput,
  type GraphEdge,
  type GraphNode,
  type JsonObject,
  type JsonValue,
} from '@caeher/knowledge-graph-graph-model';

import { loadWholeGraph } from '../load-whole-graph.js';
import type { GraphEventBuffer } from '../manual-graph/graph-event-buffer.js';
import type { ProviderRegistry } from '../provider-registry-types.js';
import {
  isManualCommunityName,
  matchCommunityIdentities,
  membersEqual,
} from './community-identity.js';
import {
  createCommunityKeywordIndex,
  type CommunityKeywordIndex,
} from './community-keywords.js';
import { computeCommunityMetrics } from './community-metrics.js';
import { resolveCommunityName } from './community-naming.js';

const LIST_PAGE_SIZE = 512;

export interface DetectCommunitiesDeps {
  readonly storage: GraphStorageProvider;
  readonly community: CommunityProvider;
  readonly events: EventBus;
  readonly eventBuffer: GraphEventBuffer | undefined;
  readonly registry: ProviderRegistry;
  readonly limits: KnowledgeGraphLimits;
  readonly createContext: () => ProcessingContext;
}

async function listAll<T>(
  loadPage: (cursor: string | undefined) => Promise<GraphStoragePage<T>>,
): Promise<T[]> {
  const collected: T[] = [];
  let cursor: string | undefined;
  do {
    const page = await loadPage(cursor);
    for (const item of page.items) {
      collected.push(item);
    }
    cursor = page.nextCursor;
  } while (cursor !== undefined);
  return collected;
}

function toCommunityNodes(nodes: readonly GraphNode[]): CommunityGraphNode[] {
  return nodes.map((node) => ({ id: node.id }));
}

function toCommunityEdges(edges: readonly GraphEdge[]): CommunityGraphEdge[] {
  return edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    type: edge.type,
    directed: edge.directed,
    weight: edge.weight,
  }));
}

function emitCommunity(
  deps: DetectCommunitiesDeps,
  type: 'community:detected' | 'community:updated',
  community: Community,
): void {
  if (deps.eventBuffer === undefined) {
    deps.events.emit(type, { community });
    return;
  }
  deps.eventBuffer.emit(deps.events, type, { community });
}

function tryLlm(registry: ProviderRegistry): LlmProvider | undefined {
  if (registry.list('llm').length === 0) {
    return undefined;
  }
  return registry.get('llm') as LlmProvider;
}

function jsonKeywords(keywords: readonly string[]): JsonValue {
  return [...keywords];
}

function communityChanged(previous: Community, next: Community): boolean {
  if (previous.label !== next.label) {
    return true;
  }
  if (!membersEqual(previous.memberNodeIds, next.memberNodeIds)) {
    return true;
  }
  return previous.properties['size'] !== next.properties['size'];
}

async function enrichCommunity(
  detected: DetectedCommunity,
  stableId: string,
  parentId: string | undefined,
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
  keywordIndex: CommunityKeywordIndex,
  result: CommunityDetectionResult,
  options: CommunityDetectionOptions | undefined,
  previous: Community | undefined,
  deps: DetectCommunitiesDeps,
  ctx: ProcessingContext,
): Promise<CommunityInput> {
  const directed = options?.directed ?? false;
  const memberSet = new Set(detected.memberNodeIds);
  const memberNodes = nodes.filter((node) => memberSet.has(node.id));
  const metrics = computeCommunityMetrics(
    detected.memberNodeIds,
    nodes,
    edges,
    directed,
  );
  const keywords = keywordIndex.distinctive(detected.memberNodeIds);
  const representativeLabels = metrics.representativeNodeIds.map((id) => {
    const node = memberNodes.find((item) => item.id === id);
    return node?.label ?? id;
  });
  let label: string;
  let namingOrigin: string;
  if (
    previous !== undefined &&
    isManualCommunityName(previous) &&
    previous.label !== undefined
  ) {
    label = previous.label;
    namingOrigin = 'manual';
  } else if (
    options?.naming === 'llm' &&
    previous?.label !== undefined &&
    previous.metadata['namingOrigin'] === 'llm' &&
    membersEqual(previous.memberNodeIds, detected.memberNodeIds)
  ) {
    // El modelo podría responder otro nombre para la misma comunidad.
    label = previous.label;
    namingOrigin = 'llm';
  } else {
    const named = await resolveCommunityName(keywords, representativeLabels, {
      naming: options?.naming ?? 'keywords',
      llm: tryLlm(deps.registry),
      ctx,
      memberLabels: memberNodes.map((node) => node.label),
    });
    label = named.label;
    namingOrigin = named.origin;
  }

  const properties: JsonObject = {
    algorithm: result.algorithm,
    size: metrics.size,
    internalDensity: metrics.internalDensity,
    conductance: metrics.conductance,
    externalConnections: metrics.externalConnections,
    keywords: jsonKeywords(keywords),
    representativeNodeIds: [...metrics.representativeNodeIds],
    namingOrigin,
    ...(detected.level === undefined ? {} : { level: detected.level }),
    ...(parentId === undefined ? {} : { parentId }),
    ...(detected.metrics === undefined ? {} : { detected: detected.metrics }),
  };
  const metadata: JsonObject = {
    graphFingerprint: result.graphFingerprint,
    parameters: result.parameters,
    namingOrigin,
    ...(result.modularity === undefined
      ? {}
      : { modularity: result.modularity }),
  };
  return {
    id: stableId,
    label,
    memberNodeIds: detected.memberNodeIds,
    properties,
    metadata,
  };
}

export async function runDetectCommunities(
  deps: DetectCommunitiesDeps,
  options?: CommunityDetectionOptions,
): Promise<CommunityDetectionResult> {
  const ctx = deps.createContext();
  const { nodes, edges } = await loadWholeGraph(
    deps.storage,
    ctx,
    'graph.detectCommunities()',
    deps.limits.maxGraphElements,
  );

  const result = await deps.community.detect(
    {
      nodes: toCommunityNodes(nodes),
      edges: toCommunityEdges(edges),
      ...(options === undefined ? {} : { options }),
    },
    ctx,
  );

  const existing = await listAll((cursor) =>
    deps.storage.listCommunities({ limit: LIST_PAGE_SIZE, cursor }, ctx),
  );
  const assignments = matchCommunityIdentities(result.communities, existing);
  const stableByIncoming = new Map(
    assignments.map((item) => [item.incomingId, item.stableId]),
  );
  const assignmentByIncoming = new Map(
    assignments.map((item) => [item.incomingId, item]),
  );

  const keywordIndex = createCommunityKeywordIndex(nodes);
  const records: CommunityInput[] = [];
  const detectedCommunities: DetectedCommunity[] = [];
  for (const incoming of result.communities) {
    const assignment = assignmentByIncoming.get(incoming.id);
    const stableId = assignment?.stableId ?? incoming.id;
    const parentId =
      incoming.parentId === undefined
        ? undefined
        : (stableByIncoming.get(incoming.parentId) ?? incoming.parentId);
    const record = await enrichCommunity(
      incoming,
      stableId,
      parentId,
      nodes,
      edges,
      keywordIndex,
      result,
      options,
      assignment?.previous,
      deps,
      ctx,
    );
    records.push(record);
    detectedCommunities.push({
      id: stableId,
      memberNodeIds: incoming.memberNodeIds,
      ...(parentId === undefined ? {} : { parentId }),
      ...(incoming.level === undefined ? {} : { level: incoming.level }),
      label: record.label,
      metrics: record.properties,
    });
  }

  const nextIds = new Set(records.map((record) => record.id));
  const removed = existing
    .map((community) => community.id)
    .filter((id) => !nextIds.has(id));
  if (removed.length > 0) {
    await deps.storage.deleteCommunities(removed, ctx);
  }
  if (records.length > 0) {
    await deps.storage.upsertCommunities(records, ctx);
  }

  const existingById = new Map(
    existing.map((community) => [community.id, community]),
  );
  for (const record of records) {
    const community = normalizeCommunityInput(record);
    const previous = existingById.get(record.id);
    if (previous === undefined) {
      emitCommunity(deps, 'community:detected', community);
      continue;
    }
    if (communityChanged(previous, community)) {
      emitCommunity(deps, 'community:updated', community);
    }
  }

  return {
    ...result,
    communities: detectedCommunities,
  };
}
