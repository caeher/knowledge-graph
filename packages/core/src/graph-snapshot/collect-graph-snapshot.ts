import {
  KnowledgeGraphNotFoundError,
  KnowledgeGraphUnsupportedCapabilityError,
  type GraphSnapshotExportPayload,
  type GraphSnapshotIncludeOptions,
  type GraphSnapshotVectorRecord,
  type GraphStoragePage,
  type GraphStorageProvider,
  type ProcessingContext,
  type VectorCollectionSpec,
  type VectorStorageProvider,
  type VectorStoredRecord,
} from '@caeher/knowledge-graph-contracts';
import {
  normalizeGraphMetadataInput,
  type Community,
  type GraphEdge,
  type GraphNode,
  type GraphSnapshot,
} from '@caeher/knowledge-graph-graph-model';
import type { FluentGraphQuery } from '@caeher/knowledge-graph-query-engine';

import { loadWholeGraph } from '../load-whole-graph.js';
import { withoutVectorJournal } from '../consistency/vector-journal.js';

const LIST_PAGE_SIZE = 512;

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

async function ifSupported<T>(load: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof KnowledgeGraphUnsupportedCapabilityError) {
      return fallback;
    }
    throw error;
  }
}

/** Limita las comunidades a los miembros presentes en una exportación parcial. */
function restrictCommunities(
  communities: readonly Community[],
  nodeIds: ReadonlySet<string>,
): readonly Community[] {
  return communities
    .map((community) => ({
      ...community,
      memberNodeIds: community.memberNodeIds.filter((id) => nodeIds.has(id)),
    }))
    .filter((community) => community.memberNodeIds.length > 0);
}

async function loadCollectionVectors(
  vectorStorage: VectorStorageProvider,
  collection: string,
  nodeIds: readonly string[] | undefined,
  ctx: ProcessingContext,
): Promise<readonly GraphSnapshotVectorRecord[]> {
  let stored: readonly VectorStoredRecord[];
  try {
    if (nodeIds === undefined) {
      stored = await listAll((cursor) =>
        vectorStorage.list(collection, { limit: LIST_PAGE_SIZE, cursor }, ctx),
      );
    } else {
      const found = await vectorStorage.get(collection, nodeIds, ctx);
      stored = found.filter((item) => item !== undefined);
    }
  } catch (error) {
    if (
      error instanceof KnowledgeGraphNotFoundError ||
      error instanceof KnowledgeGraphUnsupportedCapabilityError
    ) {
      return [];
    }
    throw error;
  }
  return stored.map((item) => ({
    collection,
    id: item.id,
    vector: item.vector,
    metadata: item.metadata,
  }));
}

export interface CollectGraphSnapshotOptions {
  readonly query?: FluentGraphQuery | undefined;
  readonly include?: GraphSnapshotIncludeOptions | undefined;
  /** Tope de nodos más aristas al cargar el grafo completo; sin él no se comprueba. */
  readonly maxGraphElements?: number | undefined;
  /** Colecciones cuyos vectores se exportan con `include.vectors`. */
  readonly vectorCollections?: readonly string[] | undefined;
}

export async function collectGraphSnapshotExportPayload(
  storage: GraphStorageProvider,
  vectorStorage: VectorStorageProvider | undefined,
  ctx: ProcessingContext,
  options: CollectGraphSnapshotOptions = {},
): Promise<GraphSnapshotExportPayload> {
  const { include, query } = options;
  let nodes: readonly GraphNode[];
  let edges: readonly GraphEdge[];

  if (query !== undefined) {
    const result = await query.execute();
    nodes = result.nodes;
    edges = result.edges;
  } else {
    ({ nodes, edges } = await loadWholeGraph(
      storage,
      ctx,
      'graph.snapshot()',
      options.maxGraphElements ?? Number.POSITIVE_INFINITY,
    ));
  }

  const stored = await storage.getGraphMetadata(ctx);
  const metadata =
    stored === null
      ? normalizeGraphMetadataInput({})
      : withoutVectorJournal(stored);

  let communities: readonly Community[] =
    include?.communities === false
      ? []
      : await ifSupported(
          () =>
            listAll((cursor) =>
              storage.listCommunities({ limit: LIST_PAGE_SIZE, cursor }, ctx),
            ),
          [],
        );

  if (query !== undefined) {
    const nodeIds = new Set(nodes.map((node) => node.id));
    edges = edges.filter(
      (edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target),
    );
    communities = restrictCommunities(communities, nodeIds);
  }

  let payload: GraphSnapshotExportPayload = {
    metadata,
    nodes,
    edges,
    communities,
  };

  if (include?.metrics === true) {
    const metrics = await ifSupported(() => storage.getMetrics(ctx), undefined);
    if (metrics !== undefined) {
      payload = { ...payload, metrics };
    }
  }

  if (include?.vectors === true && vectorStorage !== undefined) {
    const vectors: GraphSnapshotVectorRecord[] = [];
    const exported = new Set<string>();
    for (const collection of new Set(options.vectorCollections ?? ['nodes'])) {
      const records = await loadCollectionVectors(
        vectorStorage,
        collection,
        query === undefined ? undefined : nodes.map((node) => node.id),
        ctx,
      );
      for (const record of records) {
        vectors.push(record);
        exported.add(collection);
      }
    }
    if (vectors.length > 0) {
      const specs: readonly VectorCollectionSpec[] =
        (await vectorStorage.listCollections?.(ctx)) ?? [];
      const vectorCollections = specs
        .filter((spec) => exported.has(spec.name))
        .map(({ name, vectorSpace }) => ({ name, vectorSpace }));
      payload = {
        ...payload,
        ...(vectorCollections.length > 0 ? { vectorCollections } : {}),
        vectors,
      };
    }
  }

  return payload;
}

export function toGraphSnapshot(
  payload: GraphSnapshotExportPayload,
): GraphSnapshot {
  return {
    metadata: payload.metadata,
    nodes: payload.nodes,
    edges: payload.edges,
    communities: payload.communities,
  };
}
