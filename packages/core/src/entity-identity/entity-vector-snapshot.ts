import type {
  ProcessingContext,
  VectorStorageProvider,
  VectorStoredRecord,
} from '@knowledge-graph/contracts';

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
      try {
        const batch = await vectorStorage.get(collection, [nodeId], ctx);
        const stored = batch[0];
        if (stored !== undefined) {
          records.push({
            ...stored,
            metadata: { ...stored.metadata, collection },
          });
        }
      } catch {
        // Colección inexistente.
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
    let canonicalVector = (
      await vectorStorage.get(collection, [canonicalId], ctx)
    )[0];
    if (canonicalVector === undefined) {
      for (const absorbedId of absorbedIds) {
        const candidate = (
          await vectorStorage.get(collection, [absorbedId], ctx)
        )[0];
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
            metadata: canonicalVector.metadata,
          },
        ],
        ctx,
      );
    }
    try {
      await vectorStorage.delete(collection, absorbedIds, ctx);
    } catch {
      // Sin vectores que borrar.
    }
  }
}

export async function deleteVectorsForIds(
  vectorStorage: VectorStorageProvider | undefined,
  collections: readonly string[],
  nodeIds: readonly string[],
  ctx: ProcessingContext,
): Promise<void> {
  if (vectorStorage === undefined || nodeIds.length === 0) {
    return;
  }
  for (const collection of new Set(collections)) {
    try {
      await vectorStorage.delete(collection, nodeIds, ctx);
    } catch {
      // Sin vectores.
    }
  }
}