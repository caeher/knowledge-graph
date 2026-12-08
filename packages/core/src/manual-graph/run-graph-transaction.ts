import {
  assertGraphStorageTransactionCapability,
  type GraphStorageProvider,
} from '@caeher/knowledge-graph-contracts';

import type { KnowledgeGraph } from '../knowledge-graph-types.js';
import { GraphEventBuffer } from './graph-event-buffer.js';

/**
 * Ejecuta `fn` con una vista del grafo cuyos eventos solo se emiten al confirmar.
 * Falla si el almacenamiento no es transaccional: ejecutar sin atomicidad sería engañoso.
 */
export async function runGraphTransaction<T>(
  graph: KnowledgeGraph,
  storage: GraphStorageProvider,
  outerBuffer: GraphEventBuffer | undefined,
  createScopedGraph: (buffer: GraphEventBuffer) => KnowledgeGraph,
  fn: (scopedGraph: KnowledgeGraph) => Promise<T>,
): Promise<T> {
  assertGraphStorageTransactionCapability(storage);
  const tx = await storage.beginTransaction(
    undefined,
    graph.createProcessingContext(),
  );
  const buffer = new GraphEventBuffer();
  let result: T;
  try {
    result = await fn(createScopedGraph(buffer));
    await tx.commit();
  } catch (error) {
    try {
      await tx.rollback();
    } catch (rollbackError) {
      throw new AggregateError(
        [error, rollbackError],
        'Graph transaction failed and could not be rolled back.',
        { cause: error },
      );
    }
    throw error;
  }
  if (outerBuffer === undefined) {
    await buffer.flush();
  } else {
    buffer.moveTo(outerBuffer);
  }
  return result;
}
