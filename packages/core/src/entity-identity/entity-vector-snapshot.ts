import {
  KnowledgeGraphNotFoundError,
  type ProcessingContext,
  type VectorStorageProvider,
  type VectorStoredRecord,
} from '@caeher/knowledge-graph-contracts';

import { deleteVectorsForNodeIds } from '../manual-graph/vector-cleanup.js';

async function getVector(
  vectorStorage: VectorStorageProvider,
  collection: string,
  id: string,
  ctx: ProcessingContext,
): Promise<VectorStoredRecord | undefined> {
  try {
    return (await vectorStorage.get(collection, [id], ctx))[0];
  } catch (error) {
    // Un grafo sin embeddings no tiene la colección.
    if (error instanceof KnowledgeGraphNotFoundError) {
      return undefined;
    }
    throw error;
  }
}

export async function snapshotVectorsByCollection(
  vectorStorage: VectorStorageProvider,
  collections: readonly string[],
  nodeIds: readonly string[],
  ctx: ProcessingContext,
): Promise<Readonly<Record<string, readonly VectorStoredRecord[]>>> {
  const result: Record<string, VectorStoredRecord[]> = {};
  for (const nodeId of nodeIds) {
    const records: VectorStoredRecord[] = [];
    for (const collection of collections) {
      const stored = await getVector(vectorStorage, collection, nodeId, ctx);
      if (stored !== undefined) {
        records.push({
          ...stored,
          metadata: { ...stored.metadata, collection },
        });
      }
    }
    if (records.length > 0) {
      result[nodeId] = records;
    }
  }
  return result;
}

export async function restoreVectorsByCollection(
  vectorStorage: VectorStorageProvider,
  snapshots: Readonly<Record<string, readonly VectorStoredRecord[]>>,
  ctx: ProcessingContext,
): Promise<void> {
  for (const [nodeId, records] of Object.entries(snapshots)) {
    for (const record of records) {
      const collection = record.metadata['collection'];
      if (typeof collection !== 'string') {
        continue;
      }
      const metadata = { ...record.metadata };
      delete metadata['collection'];
      await vectorStorage.upsert(
        collection,
        [{ id: nodeId, vector: record.vector, metadata }],
        ctx,
      );
    }
  }
}

export async function redirectVectorsToCanonical(
  vectorStorage: VectorStorageProvider | undefined,
  collections: readonly string[],
  canonicalId: string,
  absorbedIds: readonly string[],
  ctx: ProcessingContext,
): Promise<void> {
  if (vectorStorage === undefined || absorbedIds.length === 0) {
    return;
  }
  for (const collection of new Set(collections)) {
    let canonicalVector = await getVector(
      vectorStorage,
      collection,
      canonicalId,
      ctx,
    );
    if (canonicalVector === undefined) {
      for (const absorbedId of absorbedIds) {
        const candidate = await getVector(
          vectorStorage,
          collection,
          absorbedId,
          ctx,
        );
        if (candidate !== undefined) {
          canonicalVector = candidate;
          break;
        }
      }
    }
    if (canonicalVector !== undefined) {
      await vectorStorage.upsert(
        collection,
        [
          {
            id: canonicalId,
            vector: canonicalVector.vector,
            metadata:
              typeof canonicalVector.metadata['nodeId'] === 'string'
                ? { ...canonicalVector.metadata, nodeId: canonicalId }
                : canonicalVector.metadata,
          },
        ],
        ctx,
      );
    }
    await deleteVectorsForNodeIds(
      vectorStorage,
      [collection],
      absorbedIds,
      ctx,
    );
  }
}
