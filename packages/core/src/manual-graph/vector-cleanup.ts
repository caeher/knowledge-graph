import type {
  ProcessingContext,
  VectorStorageProvider,
} from '@knowledge-graph/contracts';

/** Colección por defecto donde suelen vivir embeddings de nodos. */
export const DEFAULT_NODE_VECTOR_COLLECTIONS = ['nodes'] as const;

export async function deleteVectorsForNodeIds(
  vectorStorage: VectorStorageProvider | undefined,
  collections: readonly string[],
  nodeIds: readonly string[],
  ctx: ProcessingContext,
): Promise<void> {
  if (vectorStorage === undefined || nodeIds.length === 0) {
    return;
  }
  const uniqueCollections = [...new Set(collections)];
  for (const collection of uniqueCollections) {
    await vectorStorage.delete(collection, nodeIds, ctx);
  }
}
