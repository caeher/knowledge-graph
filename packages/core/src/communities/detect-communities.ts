import {
  type CommunityDetectionOptions,
  type CommunityDetectionResult,
  type CommunityGraphEdge,
  type CommunityGraphNode,
  type CommunityProvider,
  type GraphStoragePage,
  type GraphStorageProvider,
  type ProcessingContext,
} from '@knowledge-graph/contracts';
import type { EventBus } from '@knowledge-graph/event-system';
import {
  normalizeCommunityInput,
  type Community,
  type CommunityInput,
  type GraphEdge,
  type GraphNode,
} from '@knowledge-graph/graph-model';

import type { GraphEventBuffer } from '../manual-graph/graph-event-buffer.js';

const LIST_PAGE_SIZE = 512;

export interface DetectCommunitiesDeps {
  readonly storage: GraphStorageProvider;
  readonly community: CommunityProvider;
  readonly events: EventBus;
  readonly eventBuffer: GraphEventBuffer | undefined;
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

function toCommunityInput(
  result: CommunityDetectionResult,
  detected: CommunityDetectionResult['communities'][number],
): CommunityInput {
  const properties: Community['properties'] = {
    algorithm: result.algorithm,
    size: detected.memberNodeIds.length,
    ...(detected.level === undefined ? {} : { level: detected.level }),
    ...(detected.parentId === undefined ? {} : { parentId: detected.parentId }),
    ...(detected.metrics === undefined ? {} : { metrics: detected.metrics }),
  };
  const metadata: Community['metadata'] = {
    graphFingerprint: result.graphFingerprint,
    parameters: result.parameters,
    ...(result.modularity === undefined
      ? {}
      : { modularity: result.modularity }),
  };
  return {
    id: detected.id,
    memberNodeIds: detected.memberNodeIds,
    properties,
    metadata,
  };
}

function emitDetected(deps: DetectCommunitiesDeps, community: Community): void {
  if (deps.eventBuffer === undefined) {
    deps.events.emit('community:detected', { community });
    return;
  }
  deps.eventBuffer.emit(deps.events, 'community:detected', { community });
}

export async function runDetectCommunities(
  deps: DetectCommunitiesDeps,
  options?: CommunityDetectionOptions,
): Promise<CommunityDetectionResult> {
  const ctx = deps.createContext();
  const nodes = await listAll((cursor) =>
    deps.storage.listNodes({ limit: LIST_PAGE_SIZE, cursor }, ctx),
  );
  const edges = await listAll((cursor) =>
    deps.storage.listEdges({ limit: LIST_PAGE_SIZE, cursor }, ctx),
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
  if (existing.length > 0) {
    await deps.storage.deleteCommunities(
      existing.map((community) => community.id),
      ctx,
    );
  }

  const records = result.communities.map((community) =>
    toCommunityInput(result, community),
  );
  if (records.length > 0) {
    await deps.storage.upsertCommunities(records, ctx);
  }

  for (const record of records) {
    emitDetected(deps, normalizeCommunityInput(record));
  }

  return result;
}
