import {
  normalizeGraphSnapshotInput,
  type Community,
  type GraphEdge,
  type GraphMetadata,
  type GraphNode,
  type GraphSnapshot,
} from '@caeher/knowledge-graph-graph-model';
import { MultiGraph } from 'graphology';

/** Los campos del modelo son atributos, listos para los algoritmos de Graphology. */
export type SnapshotNodeAttributes = Omit<GraphNode, 'id'>;
export type SnapshotEdgeAttributes = Omit<
  GraphEdge,
  'id' | 'source' | 'target' | 'directed'
>;

export interface SnapshotGraphAttributes {
  metadata?: GraphMetadata;
  communities?: readonly Community[];
  [extra: string]: unknown;
}

export type SnapshotGraph = MultiGraph<
  SnapshotNodeAttributes,
  SnapshotEdgeAttributes,
  SnapshotGraphAttributes
>;

/** Convierte el modelo semántico completo; {@link graphologyToSnapshot} lo invierte. */
export function snapshotToGraphology(snapshot: GraphSnapshot): SnapshotGraph {
  const graph: SnapshotGraph = new MultiGraph();
  graph.setAttribute('metadata', snapshot.metadata);
  graph.setAttribute('communities', snapshot.communities);
  for (const { id, ...attributes } of snapshot.nodes) {
    graph.addNode(id, attributes);
  }
  for (const edge of snapshot.edges) {
    const { id, source, target, directed, ...attributes } = edge;
    if (directed) {
      graph.addDirectedEdgeWithKey(id, source, target, attributes);
    } else {
      graph.addUndirectedEdgeWithKey(id, source, target, attributes);
    }
  }
  return graph;
}

/**
 * Convierte un grafo de Graphology en un snapshot válido. Admite grafos de otro origen: sin
 * `type` ni `label`, usa `node`, `LINK` y el propio id.
 */
export function graphologyToSnapshot(graph: SnapshotGraph): GraphSnapshot {
  const metadata = graph.getAttribute('metadata');
  return normalizeGraphSnapshotInput({
    ...(metadata === undefined ? {} : { metadata }),
    nodes: graph.mapNodes(
      (id, attributes: Partial<SnapshotNodeAttributes>) => ({
        ...attributes,
        id,
        type: attributes.type ?? 'node',
        label: attributes.label ?? id,
      }),
    ),
    edges: graph.mapEdges(
      (
        id,
        attributes: Partial<SnapshotEdgeAttributes>,
        source,
        target,
        _sourceAttributes,
        _targetAttributes,
        undirected,
      ) => ({
        ...attributes,
        id,
        source,
        target,
        type: attributes.type ?? 'LINK',
        directed: !undirected,
      }),
    ),
    communities: graph.getAttribute('communities') ?? [],
  });
}
