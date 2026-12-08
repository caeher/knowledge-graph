import type {
  GraphStorageListNodesQuery,
  GraphStorageNeighborsQuery,
  GraphStorageNeighborsResult,
  GraphStoragePage,
  GraphStorageTraversalQuery,
  GraphStorageTraversalStep,
} from '@caeher/knowledge-graph-contracts';
import type { Community, GraphNode } from '@caeher/knowledge-graph-graph-model';

/**
 * Vista de grafo sobre la que el motor de consultas opera, sin acoplarse a un
 * motor de persistencia concreto (ADR 0001).
 */
export interface GraphQuerySource {
  readonly signal: AbortSignal;
  /** Tope de nodos más aristas que una consulta puede cargar; sin él no se comprueba. */
  readonly maxElements?: number | undefined;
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
  /** Lectura por lotes; si falta, se recurre a `getNode`. */
  getNodes?(
    ids: readonly string[],
  ): Promise<readonly (GraphNode | undefined)[]>;
  listNodes?(
    query: GraphStorageListNodesQuery,
  ): Promise<GraphStoragePage<GraphNode>>;
  countNodes?(query: GraphStorageListNodesQuery | undefined): Promise<number>;
  getCommunity?(id: string): Promise<Community | undefined>;
}
