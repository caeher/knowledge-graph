import { nodePosition } from '@caeher/knowledge-graph-adapter-core';
import {
  DEFAULT_GRAPH_VIEW_STYLE,
  diffGraphViews,
  type GraphView,
  type GraphViewCommunity,
  type GraphViewDiff,
  type GraphViewEdge,
  type GraphViewElements,
  type GraphViewNode,
  type GraphViewStrokeStyle,
} from '@caeher/knowledge-graph-graph-view';
import { MultiGraph } from 'graphology';

/** Atributos con los nombres que esperan los renderers de Graphology. */
export interface GraphologyNodeAttributes {
  x: number;
  y: number;
  z?: number | undefined;
  size: number;
  color: string;
  label: string | null;
  /** Nodo original; `type` queda libre porque Sigma lo usa para elegir su programa. */
  node: GraphViewNode;
  [extra: string]: unknown;
}

export interface GraphologyEdgeAttributes {
  size: number;
  color: string;
  label: string | null;
  strokeStyle: GraphViewStrokeStyle;
  weight: number;
  edge: GraphViewEdge;
  [extra: string]: unknown;
}

export type ViewGraph = MultiGraph<
  GraphologyNodeAttributes,
  GraphologyEdgeAttributes
>;

const EMPTY_VIEW: GraphView = {
  elements: { nodes: [], edges: [], communities: [] },
  positions: { nodes: {} },
  visuals: { nodes: {}, edges: {} },
  style: DEFAULT_GRAPH_VIEW_STYLE,
};

function nodeAttributes(
  view: GraphView,
  node: GraphViewNode,
): GraphologyNodeAttributes {
  const { x, y, z } = nodePosition(view, node.id);
  const visual = view.visuals.nodes[node.id];
  return {
    x,
    y,
    ...(z === undefined ? {} : { z }),
    size: visual?.size ?? 1,
    color: visual?.fill ?? '#999999',
    label: visual?.label ?? null,
    node,
  };
}

function edgeAttributes(
  view: GraphView,
  edge: GraphViewEdge,
): GraphologyEdgeAttributes {
  const visual = view.visuals.edges[edge.id];
  return {
    size: visual?.thickness ?? 1,
    color: visual?.stroke ?? '#cccccc',
    label: visual?.label ?? null,
    strokeStyle: visual?.strokeStyle ?? 'solid',
    weight: edge.weight,
    edge,
  };
}

/** Lleva al grafo las diferencias de una vista, sin tocar los elementos que no cambian. */
export function applyViewDiff(
  graph: ViewGraph,
  view: GraphView,
  diff: GraphViewDiff,
): void {
  for (const id of [...diff.edgesRemoved, ...diff.edgesUpdated]) {
    // Graphology no puede cambiar los extremos ni el sentido de una relación.
    if (graph.hasEdge(id)) {
      graph.dropEdge(id);
    }
  }
  for (const id of diff.nodesRemoved) {
    if (graph.hasNode(id)) {
      graph.dropNode(id);
    }
  }
  const nodes = new Map(view.elements.nodes.map((node) => [node.id, node]));
  for (const id of diff.nodesAdded) {
    graph.mergeNode(id, nodeAttributes(view, nodes.get(id)!));
  }
  for (const id of new Set([
    ...diff.nodesUpdated,
    ...diff.nodesMoved,
    ...diff.nodesRestyled,
  ])) {
    graph.mergeNodeAttributes(id, nodeAttributes(view, nodes.get(id)!));
  }
  const edges = new Map(view.elements.edges.map((edge) => [edge.id, edge]));
  for (const id of [...diff.edgesAdded, ...diff.edgesUpdated]) {
    const edge = edges.get(id)!;
    const attributes = edgeAttributes(view, edge);
    if (edge.directed) {
      graph.addDirectedEdgeWithKey(id, edge.source, edge.target, attributes);
    } else {
      graph.addUndirectedEdgeWithKey(id, edge.source, edge.target, attributes);
    }
  }
  const recreated = new Set(diff.edgesUpdated);
  for (const id of diff.edgesRestyled) {
    if (!recreated.has(id)) {
      graph.mergeEdgeAttributes(id, edgeAttributes(view, edges.get(id)!));
    }
  }
  graph.setAttribute('communities', view.elements.communities);
}

/** Multigrafo mixto con una relación por cada una de la vista, dirigida o no. */
export function viewToGraphology(view: GraphView): ViewGraph {
  const graph: ViewGraph = new MultiGraph();
  applyViewDiff(graph, view, diffGraphViews(EMPTY_VIEW, view));
  return graph;
}

/** Recupera los elementos y las posiciones de un grafo creado con {@link viewToGraphology}. */
export function viewElementsFromGraphology(graph: ViewGraph): {
  readonly elements: GraphViewElements;
  readonly positions: GraphView['positions'];
} {
  const communities = graph.getAttribute('communities') as
    readonly GraphViewCommunity[] | undefined;
  return {
    elements: {
      nodes: graph.mapNodes((_, { node }) => node),
      edges: graph.mapEdges((_, { edge }) => edge),
      communities: communities ?? [],
    },
    positions: {
      nodes: Object.fromEntries(
        graph.mapNodes((id, { x, y, z }) => [
          id,
          z === undefined ? { x, y } : { x, y, z },
        ]),
      ),
    },
  };
}
