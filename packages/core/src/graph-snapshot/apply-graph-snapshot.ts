import {
  KnowledgeGraphConflictError,
  type GraphImportMode,
  type GraphSnapshotExportPayload,
  type GraphSnapshotVectorRecord,
  type GraphStorageProvider,
  type ProcessingContext,
  type VectorStorageProvider,
} from '@knowledge-graph/contracts';
import type { GraphEdge, GraphNode } from '@knowledge-graph/graph-model';

const LIST_COMMUNITY_PAGE = 512;

function entitySignature(value: GraphNode | GraphEdge): string {
  return JSON.stringify(value);
}

async function assertNoConflicts(
  storage: GraphStorageProvider,
  payload: GraphSnapshotExportPayload,
  ctx: ProcessingContext,
): Promise<void> {
  for (const node of payload.nodes) {
    const existing = await storage.getNodes([node.id], ctx);
    const current = existing[0];
    if (
      current !== undefined &&
      entitySignature(current) !== entitySignature(node)
    ) {
      throw new KnowledgeGraphConflictError(
        `Import conflict for node "${node.id}": an entity with the same id already exists with different data.`,
        { context: { entityType: 'node', id: node.id } },
      );
    }
  }

  for (const edge of payload.edges) {
    const existing = await storage.getEdges([edge.id], ctx);
    const current = existing[0];
    if (
      current !== undefined &&
      entitySignature(current) !== entitySignature(edge)
    ) {
      throw new KnowledgeGraphConflictError(
        `Import conflict for relationship "${edge.id}": an entity with the same id already exists with different data.`,
        { context: { entityType: 'edge', id: edge.id } },
      );
    }
  }
}

async function replaceWorkspaceGraph(
  storage: GraphStorageProvider,
  ctx: ProcessingContext,
): Promise<void> {
  const nodeCount = await storage.countNodes(undefined, ctx);
  if (nodeCount > 0) {
    const page = await storage.listNodes({ limit: nodeCount }, ctx);
    await storage.deleteNodes(
      page.items.map((node) => node.id),
      { cascade: true },
      ctx,
    );
  }

  try {
    const communities = await storage.listCommunities(
      { limit: LIST_COMMUNITY_PAGE },
      ctx,
    );
    if (communities.items.length > 0) {
      await storage.deleteCommunities(
        communities.items.map((community) => community.id),
        ctx,
      );
    }
  } catch {
    return;
  }
}

async function upsertVectors(
  vectorStorage: VectorStorageProvider | undefined,
  payload: GraphSnapshotExportPayload,
  ctx: ProcessingContext,
): Promise<void> {
  if (vectorStorage === undefined || payload.vectors === undefined) {
    return;
  }
  const grouped = new Map<string, GraphSnapshotVectorRecord[]>();
  for (const record of payload.vectors) {
    const bucket = grouped.get(record.collection) ?? [];
    bucket.push(record);
    grouped.set(record.collection, bucket);
  }

  for (const [collection, records] of grouped) {
    const sample = records[0];
    if (sample === undefined) {
      continue;
    }
    await vectorStorage.ensureCollection(
      {
        name: collection,
        vectorSpace: {
          model: 'snapshot',
          dimensions: sample.vector.length,
          metric: 'cosine',
          normalization: 'none',
        },
      },
      ctx,
    );
    await vectorStorage.upsert(
      collection,
      records.map((record) => ({
        id: record.id,
        vector: [...record.vector],
        metadata: { ...record.metadata },
      })),
      ctx,
    );
  }
}

export async function applyGraphSnapshotImport(
  storage: GraphStorageProvider,
  vectorStorage: VectorStorageProvider | undefined,
  ctx: ProcessingContext,
  payload: GraphSnapshotExportPayload,
  mode: GraphImportMode,
): Promise<void> {
  if (mode === 'fail-on-conflict') {
    await assertNoConflicts(storage, payload, ctx);
  }

  if (mode === 'replace') {
    await replaceWorkspaceGraph(storage, ctx);
  }

  await storage.upsertGraphMetadata(payload.metadata, ctx);
  if (payload.nodes.length > 0) {
    await storage.upsertNodes(payload.nodes, ctx);
  }
  if (payload.edges.length > 0) {
    await storage.upsertEdges(payload.edges, ctx);
  }
  if (payload.communities.length > 0) {
    await storage.upsertCommunities(payload.communities, ctx);
  }

  await upsertVectors(vectorStorage, payload, ctx);
}
