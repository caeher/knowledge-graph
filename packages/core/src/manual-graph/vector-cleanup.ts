import {
  KnowledgeGraphNotFoundError,
  type ProcessingContext,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';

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
  for (const collection of new Set(collections)) {
    try {
      await vectorStorage.delete(collection, nodeIds, ctx);
    } catch (error) {
      // Un grafo sin embeddings no tiene colección de la que borrar.
      if (!(error instanceof KnowledgeGraphNotFoundError)) {
        throw error;
      }
    }
  }
}
