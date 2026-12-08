import {
  KnowledgeGraphConflictError,
  KnowledgeGraphUnsupportedCapabilityError,
  KnowledgeGraphValidationError,
  supports,
  type GraphImportMode,
  type GraphSnapshotExportPayload,
  type GraphSnapshotVectorRecord,
  type GraphStorageProvider,
  type ProcessingContext,
  type VectorCollectionVectorSpace,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import {
  normalizeGraphMetadataInput,
  serializeCanonicalJson,
  type JsonValue,
} from '@caeher/knowledge-graph-graph-model';

import { updateGraphMetadata } from '../consistency/update-graph-metadata.js';
import {
  addPendingVectors,
  clearPendingVectors,
  parseVectorJournal,
  withVectorJournal,
} from '../consistency/vector-journal.js';
import { deleteVectorsForNodeIds } from '../manual-graph/vector-cleanup.js';

const PAGE_SIZE = 512;

function chunked<T>(items: readonly T[]): T[][] {
  const batches: T[][] = [];
  for (let index = 0; index < items.length; index += PAGE_SIZE) {
    batches.push(items.slice(index, index + PAGE_SIZE));
  }
  return batches;
}

/** Comparación independiente del orden de las claves y de campos `undefined`. */
function entitySignature(value: unknown): string {
  return serializeCanonicalJson(JSON.parse(JSON.stringify(value)) as JsonValue);
}

async function assertNoConflictsIn<T extends { readonly id: string }>(
  entityType: string,
  label: string,
  incoming: readonly T[],
  load: (ids: readonly string[]) => Promise<readonly (T | undefined)[]>,
): Promise<void> {
  for (const batch of chunked(incoming)) {
    const existing = await load(batch.map((item) => item.id));
    for (const [index, item] of batch.entries()) {
      const current = existing[index];
      if (
        current !== undefined &&
        entitySignature(current) !== entitySignature(item)
      ) {
        throw new KnowledgeGraphConflictError(
          `Import conflict for ${label} "${item.id}": an entity with the same id already exists with different data.`,
          { context: { entityType, id: item.id } },
        );
      }
    }
  }
}

async function assertNoConflicts(
  storage: GraphStorageProvider,
  payload: GraphSnapshotExportPayload,
  ctx: ProcessingContext,
): Promise<void> {
  await assertNoConflictsIn('node', 'node', payload.nodes, (ids) =>
    storage.getNodes(ids, ctx),
  );
  await assertNoConflictsIn('edge', 'relationship', payload.edges, (ids) =>
    storage.getEdges(ids, ctx),
  );
  if (payload.communities.length > 0) {
    await assertNoConflictsIn(
      'community',
      'community',
      payload.communities,
      (ids) => storage.getCommunities(ids, ctx),
    );
  }
}

async function staleIds(
  keep: readonly { readonly id: string }[],
  current: AsyncIterable<{ readonly id: string }>,
): Promise<readonly string[]> {
  const kept = new Set(keep.map((item) => item.id));
  const stale: string[] = [];
  for await (const item of current) {
    if (!kept.has(item.id)) {
      stale.push(item.id);
    }
  }
  return stale;
}

async function* iterateCommunities(
  storage: GraphStorageProvider,
  ctx: ProcessingContext,
): AsyncGenerator<{ readonly id: string }> {
  let cursor: string | undefined;
  do {
    let page;
    try {
      page = await storage.listCommunities({ limit: PAGE_SIZE, cursor }, ctx);
    } catch (error) {
      if (error instanceof KnowledgeGraphUnsupportedCapabilityError) {
        return;
      }
      throw error;
    }
    yield* page.items;
    cursor = page.nextCursor;
  } while (cursor !== undefined);
}

interface SnapshotVectorGroup {
  readonly collection: string;
  readonly vectorSpace: VectorCollectionVectorSpace;
  readonly records: readonly GraphSnapshotVectorRecord[];
}

function groupVectors(
  payload: GraphSnapshotExportPayload,
): readonly SnapshotVectorGroup[] {
  const spaces = new Map(
    (payload.vectorCollections ?? []).map((item) => [
      item.name,
      item.vectorSpace,
    ]),
  );
  const grouped = new Map<string, GraphSnapshotVectorRecord[]>();
  for (const record of payload.vectors ?? []) {
    const bucket = grouped.get(record.collection);
    if (bucket === undefined) {
      grouped.set(record.collection, [record]);
    } else {
      bucket.push(record);
    }
  }
  return [...grouped].map(([collection, records]) => {
    const vectorSpace = spaces.get(collection) ?? {
      model: 'snapshot',
      dimensions: records[0]!.vector.length,
      metric: 'cosine',
      normalization: 'none',
    };
    for (const record of records) {
      if (record.vector.length !== vectorSpace.dimensions) {
        throw new KnowledgeGraphValidationError([
          {
            path: `payload.vectors.${collection}.${record.id}`,
            reason: `Expected vector length ${String(vectorSpace.dimensions)} but received ${String(record.vector.length)}.`,
          },
        ]);
      }
    }
    return { collection, vectorSpace, records };
  });
}

async function writeGraph(
  storage: GraphStorageProvider,
  payload: GraphSnapshotExportPayload,
  mode: GraphImportMode,
  ctx: ProcessingContext,
): Promise<readonly string[]> {
  let removedNodeIds: readonly string[] = [];
  for (const batch of chunked(payload.nodes)) {
    await storage.upsertNodes(batch, ctx);
  }
  if (mode === 'replace') {
    // Los nodos sobrantes se borran antes de escribir relaciones: el borrado en
    // cascada no debe llevarse ninguna importada.
    removedNodeIds = await staleIds(
      payload.nodes,
      storage.iterateNodes({ limit: PAGE_SIZE }, ctx),
    );
    for (const batch of chunked(removedNodeIds)) {
      await storage.deleteNodes(batch, { cascade: true }, ctx);
    }
    const removedEdgeIds = await staleIds(
      payload.edges,
      storage.iterateEdges({ limit: PAGE_SIZE }, ctx),
    );
    for (const batch of chunked(removedEdgeIds)) {
      await storage.deleteEdges(batch, ctx);
    }
    const removedCommunityIds = await staleIds(
      payload.communities,
      iterateCommunities(storage, ctx),
    );
    for (const batch of chunked(removedCommunityIds)) {
      await storage.deleteCommunities(batch, ctx);
    }
  }
  for (const batch of chunked(payload.edges)) {
    await storage.upsertEdges(batch, ctx);
  }
  for (const batch of chunked(payload.communities)) {
    await storage.upsertCommunities(batch, ctx);
  }
  // El estado del índice vectorial es de este almacenamiento, no del archivo.
  await updateGraphMetadata(storage, ctx, (current) =>
    withVectorJournal(
      normalizeGraphMetadataInput(payload.metadata, {
        now: payload.metadata.updatedAt,
      }),
      addPendingVectors(parseVectorJournal(current), removedNodeIds),
    ),
  );
  return removedNodeIds;
}

export async function applyGraphSnapshotImport(
  storage: GraphStorageProvider,
  vectorStorage: VectorStorageProvider | undefined,
  ctx: ProcessingContext,
  payload: GraphSnapshotExportPayload,
  mode: GraphImportMode,
  vectorCollections: readonly string[] = [],
): Promise<void> {
  if (mode === 'fail-on-conflict') {
    await assertNoConflicts(storage, payload, ctx);
  }

  // Un espacio vectorial incompatible debe detectarse antes de tocar el grafo.
  const groups = vectorStorage === undefined ? [] : groupVectors(payload);
  for (const { collection, vectorSpace } of groups) {
    await vectorStorage!.ensureCollection(
      { name: collection, vectorSpace },
      ctx,
    );
  }

  const tx = supports(storage, 'transactions')
    ? await storage.beginTransaction(undefined, ctx)
    : undefined;
  let removedNodeIds: readonly string[];
  try {
    removedNodeIds = await writeGraph(storage, payload, mode, ctx);
    await tx?.commit();
  } catch (error) {
    await tx?.rollback();
    throw error;
  }

  await deleteVectorsForNodeIds(
    vectorStorage,
    [...vectorCollections, ...groups.map((group) => group.collection)],
    removedNodeIds,
    ctx,
  );
  await clearPendingVectors(storage, removedNodeIds, ctx);
  for (const { collection, records } of groups) {
    for (const batch of chunked(records)) {
      await vectorStorage!.upsert(
        collection,
        batch.map(({ id, vector, metadata }) => ({ id, vector, metadata })),
        ctx,
      );
    }
  }
}
