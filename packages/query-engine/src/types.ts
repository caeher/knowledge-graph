import type { GraphStorageNeighborDirection } from '@caeher/knowledge-graph-contracts';
import type { GraphEdge, GraphNode } from '@caeher/knowledge-graph-graph-model';

/** Opciones compartidas de filtrado por adyacencia. */
export interface GraphAdjacencyFilter {
  readonly direction?: GraphStorageNeighborDirection | undefined;
  readonly edgeTypes?: readonly string[] | undefined;
  readonly signal?: AbortSignal | undefined;
}

export interface GraphTraversalOptions extends GraphAdjacencyFilter {
  readonly startNodeIds: readonly string[];
  readonly maxDepth?: number | undefined;
  /** Límite de pasos emitidos (nodos y aristas), alineado con el contrato de almacenamiento. */
  readonly maxSteps?: number | undefined;
  /** Tope de nodos distintos visitados durante el recorrido. */
  readonly maxVisitedNodes?: number | undefined;
}

export interface NeighborhoodOptions extends GraphAdjacencyFilter {
  readonly nodeIds: readonly string[];
  readonly depth?: number | undefined;
  /** Máximo de aristas vecinas conservadas por nodo de origen en cada nivel. */
  readonly maxNeighborsPerNode?: number | undefined;
  /** Relaciones por las que se puede expandir; se evalúa antes del límite por nodo. */
  readonly edgeFilter?: ((edge: GraphEdge) => boolean) | undefined;
  readonly maxVisitedNodes?: number | undefined;
}

export interface NeighborhoodResult {
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
}

export interface ShortestPathOptions extends GraphAdjacencyFilter {
  readonly fromNodeId: string;
  readonly toNodeId: string;
  /** Relaciones por las que puede pasar la ruta. */
  readonly edgeFilter?: ((edge: GraphEdge) => boolean) | undefined;
  readonly maxDepth?: number | undefined;
}

export interface ShortestPathResult {
  readonly nodeIds: readonly string[];
  readonly edges: readonly GraphEdge[];
}

export interface SubgraphExtractionOptions {
  readonly nodeIds: readonly string[];
  readonly edgeTypes?: readonly string[] | undefined;
}

export interface GraphSubgraph {
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
}
