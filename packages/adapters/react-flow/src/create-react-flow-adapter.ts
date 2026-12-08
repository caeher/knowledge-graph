import {
  createGraphAdapter,
  createSnapshotStore,
  edgeEmphasis,
  EMPTY_HIGHLIGHT,
  extendAdapter,
  nodeEmphasis,
  nodePosition,
  parallelEdgeOffsets,
  type AdapterEventListener,
  type AdapterHighlight,
  type AdapterViewport,
  type GraphAdapter,
  type NodeEmphasis,
  type SnapshotStore,
} from '@caeher/knowledge-graph-adapter-core';
import type {
  GraphView,
  GraphViewEdge,
  GraphViewNode,
} from '@caeher/knowledge-graph-graph-view';
import type {
  Edge,
  Node,
  ReactFlowInstance,
  ReactFlowProps,
} from '@xyflow/react';

/** Datos que recibe un componente de nodo propio. */
export interface ReactFlowNodeData extends Record<string, unknown> {
  label: string;
  color: string;
  size: number;
  emphasis: NodeEmphasis;
  node: GraphViewNode;
}

export interface ReactFlowEdgeData extends Record<string, unknown> {
  directed: boolean;
  emphasis: ReturnType<typeof edgeEmphasis>;
  edge: GraphViewEdge;
}

export type ReactFlowNode = Node<ReactFlowNodeData>;
export type ReactFlowEdge = Edge<ReactFlowEdgeData>;

export interface ReactFlowElements {
  readonly nodes: ReactFlowNode[];
  readonly edges: ReactFlowEdge[];
}

/** Props fijas de `<ReactFlow>`; {@link useReactFlowAdapter} añade los elementos. */
export type ReactFlowHandlers = Required<
  Pick<
    ReactFlowProps<ReactFlowNode, ReactFlowEdge>,
    | 'onNodesChange'
    | 'onNodeClick'
    | 'onNodeMouseEnter'
    | 'onNodeMouseLeave'
    | 'onNodeDragStop'
    | 'onPaneClick'
    | 'onMoveEnd'
    | 'onInit'
    | 'nodeOrigin'
    | 'nodesConnectable'
    | 'fitView'
  >
> & {
  readonly deleteKeyCode: null;
  readonly selectionKeyCode: null;
  readonly multiSelectionKeyCode: null;
  readonly ref: (element: HTMLDivElement | null) => void;
};

export interface ReactFlowAdapterOptions {
  /** Tipo de nodo registrado en `nodeTypes`. Por defecto, el de React Flow. */
  readonly nodeType?: string | undefined;
  readonly edgeType?: string | undefined;
}

export interface ReactFlowAdapter extends GraphAdapter {
  readonly elements: Pick<
    SnapshotStore<ReactFlowElements>,
    'getSnapshot' | 'subscribe'
  >;
  readonly handlers: ReactFlowHandlers;
}

const DIMMED_OPACITY = 0.2;

/** Mantiene los nodos y relaciones controlados de React Flow a partir de la vista. */
export function createReactFlowAdapter(
  options: ReactFlowAdapterOptions = {},
): ReactFlowAdapter {
  const store = createSnapshotStore<ReactFlowElements>({
    nodes: [],
    edges: [],
  });
  let emit: AdapterEventListener | undefined;
  let highlight: AdapterHighlight = EMPTY_HIGHLIGHT;
  let instance: ReactFlowInstance<ReactFlowNode, ReactFlowEdge> | undefined;
  let element: HTMLDivElement | null = null;
  let pendingViewport: AdapterViewport | undefined;
  /** Hasta que alguien elige un encuadre, el grafo se ajusta al contenedor. */
  let autoFit = true;

  const center = () => ({
    x: (element?.clientWidth ?? 0) / 2,
    y: (element?.clientHeight ?? 0) / 2,
  });
  const moveTo = ({ x, y, zoom }: AdapterViewport): void => {
    const middle = center();
    void instance?.setViewport({
      x: middle.x - x * zoom,
      y: middle.y - y * zoom,
      zoom,
    });
  };

  const withNodeEmphasis = (node: ReactFlowNode): ReactFlowNode => {
    const emphasis = nodeEmphasis(highlight, node.id);
    return {
      ...node,
      selected: emphasis === 'selected',
      className: `kg-node kg-${emphasis}`,
      style: {
        ...node.style,
        opacity: emphasis === 'dimmed' ? DIMMED_OPACITY : 1,
      },
      data: { ...node.data, emphasis },
    };
  };
  const withEdgeEmphasis = (edge: ReactFlowEdge): ReactFlowEdge => {
    const emphasis = edgeEmphasis(highlight, edge);
    return {
      ...edge,
      className: `kg-edge kg-${emphasis}`,
      style: {
        ...edge.style,
        opacity: emphasis === 'dimmed' ? DIMMED_OPACITY : 1,
      },
      data: { ...edge.data!, emphasis },
    };
  };
  const toNode = (
    view: GraphView,
    node: GraphViewNode,
    existing: ReactFlowNode | undefined,
  ): ReactFlowNode => {
    const { x, y } = nodePosition(view, node.id);
    const visual = view.visuals.nodes[node.id];
    const color = visual?.fill ?? '#999999';
    return withNodeEmphasis({
      // Conserva las medidas: sin ellas React Flow oculta el nodo hasta medirlo otra vez.
      ...existing,
      ...(options.nodeType === undefined ? {} : { type: options.nodeType }),
      id: node.id,
      position: { x, y },
      style: { borderColor: color },
      data: {
        label: visual?.label ?? '',
        color,
        size: visual?.size ?? 5,
        emphasis: 'normal',
        node,
      },
    });
  };
  const toEdge = (
    view: GraphView,
    edge: GraphViewEdge,
    offset: number,
  ): ReactFlowEdge => {
    const visual = view.visuals.edges[edge.id];
    const color = visual?.stroke ?? '#cccccc';
    return withEdgeEmphasis({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      ...(options.edgeType === undefined ? {} : { type: options.edgeType }),
      ...(visual?.label === undefined ? {} : { label: visual.label }),
      ...(edge.directed
        ? { markerEnd: { type: 'arrowclosed' as never, color } }
        : {}),
      // Las relaciones paralelas se distinguen por su curvatura.
      pathOptions: { curvature: 0.25 + 0.25 * offset },
      style: {
        stroke: color,
        strokeWidth: visual?.thickness ?? 1,
        ...(visual?.strokeStyle === 'dashed' ? { strokeDasharray: '6 4' } : {}),
      },
      data: { directed: edge.directed, emphasis: 'normal', edge },
    } as ReactFlowEdge);
  };

  const adapter = createGraphAdapter({
    name: 'react-flow',
    capabilities: ['2d', 'viewport', 'node-drag'],
    apply(view, diff) {
      const previous = store.getSnapshot();
      const nodes = new Map(previous.nodes.map((node) => [node.id, node]));
      const edges = new Map(previous.edges.map((edge) => [edge.id, edge]));
      const changedNodes = new Set([
        ...diff.nodesAdded,
        ...diff.nodesUpdated,
        ...diff.nodesMoved,
        ...diff.nodesRestyled,
      ]);
      const changedEdges = new Set([
        ...diff.edgesAdded,
        ...diff.edgesUpdated,
        ...diff.edgesRestyled,
      ]);
      const structural =
        diff.edgesAdded.length +
          diff.edgesRemoved.length +
          diff.edgesUpdated.length >
        0;
      const offsets = parallelEdgeOffsets(
        structural || changedEdges.size > 0 ? view.elements.edges : [],
      );
      store.set({
        nodes: view.elements.nodes.map((node) => {
          const existing = nodes.get(node.id);
          return existing === undefined || changedNodes.has(node.id)
            ? toNode(view, node, existing)
            : existing;
        }),
        edges: view.elements.edges.map((edge) => {
          const existing = edges.get(edge.id);
          return existing === undefined || changedEdges.has(edge.id)
            ? toEdge(view, edge, offsets.get(edge.id) ?? 0)
            : existing;
        }),
      });
      if (autoFit) {
        void instance?.fitView();
      }
    },
    highlight(next, changed) {
      highlight = next;
      const { nodes, edges } = store.getSnapshot();
      store.set({
        nodes: nodes.map((node) =>
          changed.has(node.id) ? withNodeEmphasis(node) : node,
        ),
        edges: edges.map((edge) =>
          edgeEmphasis(next, edge) === edge.data?.emphasis
            ? edge
            : withEdgeEmphasis(edge),
        ),
      });
    },
    setViewport(viewport) {
      autoFit = false;
      pendingViewport = viewport;
      moveTo(viewport);
    },
    connect(listener) {
      emit = listener;
      return () => {
        emit = undefined;
      };
    },
    dispose() {
      store.close();
      instance = undefined;
      element = null;
    },
  });

  const handlers: ReactFlowHandlers = {
    nodeOrigin: [0.5, 0.5],
    nodesConnectable: false,
    fitView: true,
    // La selección y el borrado pertenecen a la aplicación, no a React Flow.
    deleteKeyCode: null,
    selectionKeyCode: null,
    multiSelectionKeyCode: null,
    ref(next) {
      element = next;
    },
    onInit(created) {
      if (adapter.disposed) {
        return;
      }
      instance = created;
      if (pendingViewport !== undefined) {
        moveTo(pendingViewport);
      }
    },
    onNodesChange(changes) {
      const updates = new Map<string, Partial<ReactFlowNode>>();
      for (const change of changes) {
        if (change.type === 'position' && change.position !== undefined) {
          updates.set(change.id, {
            ...updates.get(change.id),
            position: change.position,
            dragging: change.dragging ?? false,
          });
        } else if (
          change.type === 'dimensions' &&
          change.dimensions !== undefined
        ) {
          updates.set(change.id, {
            ...updates.get(change.id),
            measured: change.dimensions,
          });
        }
      }
      if (updates.size > 0) {
        const { nodes, edges } = store.getSnapshot();
        store.set({
          edges,
          nodes: nodes.map((node) => {
            const update = updates.get(node.id);
            return update === undefined ? node : { ...node, ...update };
          }),
        });
      }
    },
    onNodeClick(event, node) {
      emit?.({
        type: 'node-click',
        nodeId: node.id,
        additive: event.ctrlKey || event.metaKey || event.shiftKey,
      });
    },
    onNodeMouseEnter(_event, node) {
      emit?.({ type: 'node-hover', nodeId: node.id });
    },
    onNodeMouseLeave() {
      emit?.({ type: 'node-hover', nodeId: null });
    },
    onNodeDragStop(_event, node, dragged) {
      autoFit = false;
      for (const { id, position } of dragged.length > 0 ? dragged : [node]) {
        // React Flow es plano: la profundidad que tuviera el nodo no se pierde.
        const z = adapter.view?.positions.nodes[id]?.z;
        emit?.({
          type: 'node-drag-end',
          nodeId: id,
          position: {
            x: position.x,
            y: position.y,
            ...(z === undefined ? {} : { z }),
          },
        });
      }
    },
    onPaneClick() {
      emit?.({ type: 'background-click' });
    },
    onMoveEnd(event, { x, y, zoom }) {
      // Sin evento, el movimiento lo pidió la aplicación.
      if (event !== null) {
        autoFit = false;
        const middle = center();
        emit?.({
          type: 'viewport-change',
          viewport: {
            x: (middle.x - x) / zoom,
            y: (middle.y - y) / zoom,
            zoom,
          },
        });
      }
    },
  };

  return extendAdapter(adapter, { elements: store, handlers });
}
