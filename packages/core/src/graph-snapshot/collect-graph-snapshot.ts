import {
  KnowledgeGraphUnsupportedCapabilityError,
  type GraphStorageProvider,
  type GraphStorageMetrics,
  type ProcessingContext,
  type VectorStorageProvider,
  type GraphSnapshotExportPayload,
  type GraphSnapshotIncludeOptions,
  type GraphSnapshotVectorRecord,
} from '@knowledge-graph/contracts';
import {
  normalizeGraphMetadataInput,
  normalizeGraphSnapshotInput,
  type GraphSnapshot,
} from '@knowledge-graph/graph-model';
import type { FluentGraphQuery } from '@knowledge-graph/query-engine';

const LIST_PAGE_SIZE = 512;

async function listAllNodes(
  storage: GraphStorageProvider,
  ctx: ProcessingContext,
) {
  const total = await storage.countNodes(undefined, ctx);
  if (total === 0) {
    return [];
  }
  const collected = [];
  let cursor: string | undefined;
  while (collected.length < total) {
    const page = await storage.listNodes(
      { limit: LIST_PAGE_SIZE, cursor },
      ctx,
    );
    collected.push(...page.items);
    if (page.items.length === 0) {
      break;
    }
    cursor = page.nextCursor;
    if (cursor === undefined && collected.length < total) {
      break;
    }
  }
  return collected;
}

async function listAllEdges(
  storage: GraphStorageProvider,
  ctx: ProcessingContext,
) {
  const total = await storage.countEdges(undefined, ctx);
  if (total === 0) {
    return [];
  }
  const collected = [];
  let cursor: string | undefined;
  while (collected.length < total) {
    const page = await storage.listEdges(
      { limit: LIST_PAGE_SIZE, cursor },
      ctx,
    );
    collected.push(...page.items);
    if (page.items.length === 0) {
      break;
    }
    cursor = page.nextCursor;
    if (cursor === undefined && collected.length < total) {
      break;
    }
  }
  return collected;
}

async function listAllCommunities(
  storage: GraphStorageProvider,
  ctx: ProcessingContext,
) {
  const page = await storage.listCommunities({ limit: LIST_PAGE_SIZE }, ctx);
  return [...page.items];
}

async function tryLoadMetrics(
  storage: GraphStorageProvider,
  ctx: ProcessingContext,
): Promise<GraphStorageMetrics | undefined> {
  try {
    return await storage.getMetrics(ctx);
  } catch (error) {
    if (error instanceof KnowledgeGraphUnsupportedCapabilityError) {
      return undefined;
    }
    throw error;
  }
}

async function loadVectorsForNodes(
  vectorStorage: VectorStorageProvider,
  collection: string,
  nodeIds: readonly string[],
  ctx: ProcessingContext,
): Promise<readonly GraphSnapshotVectorRecord[]> {
  const records: GraphSnapshotVectorRecord[] = [];
  try {
    const stored = await vectorStorage.get(collection, [...nodeIds], ctx);
    for (const [index, item] of stored.entries()) {
      if (item === undefined) {
        continue;
      }
      const nodeId = nodeIds[index];
      if (nodeId === undefined) {
        continue;
      }
      records.push({
        collection,
        id: nodeId,
        vector: item.vector,
        metadata: item.metadata,
      });
    }
  } catch (error) {
    if (error instanceof KnowledgeGraphUnsupportedCapabilityError) {
      return [];
    }
    throw error;
  }
  return records;
}

export interface CollectGraphSnapshotOptions {
  readonly query?: FluentGraphQuery | undefined;
  readonly include?: GraphSnapshotIncludeOptions | undefined;
}

export async function collectGraphSnapshotExportPayload(
  storage: GraphStorageProvider,
  vectorStorage: VectorStorageProvider | undefined,
  ctx: ProcessingContext,
  options: CollectGraphSnapshotOptions = {},
): Promise<GraphSnapshotExportPayload> {
  let nodes;
  let edges;

  if (options.query !== undefined) {
    const result = await options.query.execute();
    nodes = result.nodes;
    edges = result.edges;
  } else {
    nodes = await listAllNodes(storage, ctx);
    edges = await listAllEdges(storage, ctx);
  }

  const metadata =
    (await storage.getGraphMetadata(ctx)) ??
    normalizeGraphMetadataInput({}, { now: new Date().toISOString() });

  const includeCommunities = options.include?.communities !== false;
  const communities = includeCommunities
    ? await listAllCommunities(storage, ctx).catch((error: unknown) => {
        if (error instanceof KnowledgeGraphUnsupportedCapabilityError) {
          return [];
        }
        throw error;
      })
    : [];

  let metrics: GraphStorageMetrics | undefined;
  if (options.include?.metrics === true) {
    metrics = await tryLoadMetrics(storage, ctx);
  }

  let vectors: readonly GraphSnapshotVectorRecord[] | undefined;
  if (options.include?.vectors === true && vectorStorage !== undefined) {
    const loaded = await loadVectorsForNodes(
      vectorStorage,
      'nodes',
      nodes.map((node) => node.id),
      ctx,
    );
    vectors = loaded.length > 0 ? loaded : undefined;
  }

  const payload: GraphSnapshotExportPayload = {
    metadata,
    nodes,
    edges,
    communities,
  };

  if (metrics !== undefined) {
    return { ...payload, metrics };
  }
  if (vectors !== undefined) {
    return { ...payload, vectors };
  }
  return payload;
}

export async function collectGraphSnapshot(
  storage: GraphStorageProvider,
  vectorStorage: VectorStorageProvider | undefined,
  ctx: ProcessingContext,
  options: CollectGraphSnapshotOptions = {},
): Promise<GraphSnapshot> {
  const payload = await collectGraphSnapshotExportPayload(
    storage,
    vectorStorage,
    ctx,
    options,
  );
  return normalizeGraphSnapshotInput({
    metadata: payload.metadata,
    nodes: payload.nodes,
    edges: payload.edges,
    communities: payload.communities,
  });
}
