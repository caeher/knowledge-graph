import type {
  GraphStorageListNodesQuery,
  GraphStorageNeighborsQuery,
  GraphStorageNeighborsResult,
  GraphStoragePage,
  GraphStorageTraversalQuery,
  GraphStorageTraversalStep,
} from '@knowledge-graph/contracts';
import type { GraphNode } from '@knowledge-graph/graph-model';

/**
 * Vista de grafo sobre la que el motor de consultas opera, sin acoplarse a un
 * motor de persistencia concreto (ADR 0001).
 */
export interface GraphQuerySource {
  readonly signal: AbortSignal;
  getNeighbors(
    query: GraphStorageNeighborsQuery,
  ): Promise<GraphStorageNeighborsResult>;
  /**
   * Recorrido nativo del almacenamiento cuando está disponible; en caso contrario
   * debe rechazar la llamada.
   */
  traverseNative?(
    query: GraphStorageTraversalQuery,
  ): AsyncIterable<GraphStorageTraversalStep>;
  readonly supportsNativeTraversal: boolean;
  getNode(id: string): Promise<GraphNode | undefined>;
  listNodes?(
    query: GraphStorageListNodesQuery,
  ): Promise<GraphStoragePage<GraphNode>>;
  countNodes?(query: GraphStorageListNodesQuery | undefined): Promise<number>;
}
