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
  type RenderBackend,
} from '@caeher/knowledge-graph-adapter-core';
import type {
  GraphView,
  GraphViewPosition,
  GraphViewTheme,
} from '@caeher/knowledge-graph-graph-view';

import type {
  ForceGraph2DHandlers,
  ForceGraphAdapter,
  ForceGraphAdapterOptions,
  ForceGraphDrawing,
  ForceGraphHandlers,
  ForceGraphLink,
  ForceGraphMethodsLike,
  ForceGraphNode,
} from './types.js';

const CURVATURE_STEP = 0.25;
const FIT_PADDING = 40;
const ACCENT = '#f59e0b';
const DIMMED: Record<GraphViewTheme, string> = {
  light: '#e2e5ea',
  dark: '#343a46',
};
const TEXT: Record<GraphViewTheme, string> = {
  light: '#1f2937',
  dark: '#e5e7eb',
};

/** La biblioteca inserta la etiqueta como HTML y los nombres vienen de documentos ajenos. */
const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (char) => `&#${String(char.charCodeAt(0))};`);

const readPosition = (node: ForceGraphNode): GraphViewPosition => ({
  x: node.x ?? 0,
  y: node.y ?? 0,
  ...(node.z === undefined ? {} : { z: node.z }),
});

function build(
  dimensions: 2 | 3,
  options: ForceGraphAdapterOptions,
): ForceGraphAdapter<ForceGraph2DHandlers> {
  const simulated = options.layout === 'simulation';
  let emit: AdapterEventListener | undefined;
  let highlight: AdapterHighlight = EMPTY_HIGHLIGHT;
  let theme: GraphViewTheme = 'light';
  let methods: ForceGraphMethodsLike | null = null;
  let viewport: AdapterViewport | undefined;
  /** Hasta que alguien elige un encuadre, el grafo se ajusta al contenedor. */
  let autoFit = true;
  let programmatic = false;
  const nodes = new Map<string, ForceGraphNode>();
  const links = new Map<string, ForceGraphLink>();

  // Funciones nuevas en cada cambio de aspecto: así la biblioteca repinta sin recibir otro
  // grafo, que reiniciaría la simulación.
  const accessors = (): Omit<ForceGraphDrawing, 'graphData'> => ({
    nodeColor: ({ emphasis, color }) =>
      emphasis === 'selected' || emphasis === 'hovered'
        ? ACCENT
        : emphasis === 'dimmed'
          ? DIMMED[theme]
          : color,
    linkColor: ({ emphasis, color }) =>
      emphasis === 'dimmed' ? DIMMED[theme] : color,
  });
  const store = createSnapshotStore<ForceGraphDrawing>({
    graphData: { nodes: [], links: [] },
    ...accessors(),
  });

  const moveNode = (
    node: ForceGraphNode,
    { x, y, z }: GraphViewPosition,
    fix: boolean,
  ): void => {
    node.x = x;
    node.y = y;
    // Un layout plano se dibuja en el plano z = 0.
    const depth = z ?? (dimensions === 3 ? 0 : undefined);
    if (depth === undefined) {
      delete node.z;
    } else {
      node.z = depth;
    }
    if (fix) {
      node.fx = x;
      node.fy = y;
      if (dimensions === 3) {
        node.fz = depth ?? 0;
      }
    }
  };
  const moveViewport = ({ x, y, zoom }: AdapterViewport): void => {
    programmatic = true;
    try {
      methods?.zoom?.(zoom);
      methods?.centerAt?.(x, y);
    } finally {
      programmatic = false;
    }
  };

  const applyNodes = (
    view: GraphView,
    diff: Parameters<RenderBackend['apply']>[1],
  ): void => {
    for (const id of diff.nodesRemoved) {
      nodes.delete(id);
    }
    const moved = new Set(diff.nodesMoved);
    for (const data of view.elements.nodes) {
      const visual = view.visuals.nodes[data.id];
      const values = {
        label: visual?.label,
        color: visual?.fill ?? '#999999',
        size: visual?.size ?? 5,
        data,
      };
      const existing = nodes.get(data.id);
      if (existing !== undefined) {
        Object.assign(existing, values);
        if (moved.has(data.id)) {
          moveNode(existing, nodePosition(view, data.id), true);
        }
        continue;
      }
      const created: ForceGraphNode = {
        id: data.id,
        ...values,
        emphasis: nodeEmphasis(highlight, data.id),
      };
      // Sin posición previa, la simulación elige dónde empieza el nodo.
      if (!simulated || view.positions.nodes[data.id] !== undefined) {
        moveNode(created, nodePosition(view, data.id), !simulated);
      }
      nodes.set(data.id, created);
    }
  };
  const applyLinks = (
    view: GraphView,
    diff: Parameters<RenderBackend['apply']>[1],
  ): void => {
    for (const id of [...diff.edgesRemoved, ...diff.edgesUpdated]) {
      links.delete(id);
    }
    const offsets = parallelEdgeOffsets(view.elements.edges);
    for (const data of view.elements.edges) {
      const visual = view.visuals.edges[data.id];
      const values = {
        curvature: (offsets.get(data.id) ?? 0) * CURVATURE_STEP,
        color: visual?.stroke ?? '#cccccc',
        width: visual?.thickness ?? 1,
        dashed: visual?.strokeStyle === 'dashed',
        data,
      };
      const existing = links.get(data.id);
      if (existing !== undefined) {
        Object.assign(existing, values);
      } else {
        links.set(data.id, {
          id: data.id,
          source: data.source,
          target: data.target,
          directed: data.directed,
          ...values,
          emphasis: edgeEmphasis(highlight, data),
        });
      }
    }
  };

  const adapter = createGraphAdapter({
    name: `force-graph-${String(dimensions)}d`,
    capabilities:
      dimensions === 2 ? ['2d', 'viewport', 'node-drag'] : ['3d', 'node-drag'],
    apply(view, diff) {
      theme = view.style.theme;
      applyNodes(view, diff);
      applyLinks(view, diff);
      const structural =
        diff.nodesAdded.length +
          diff.nodesRemoved.length +
          diff.edgesAdded.length +
          diff.edgesRemoved.length +
          diff.edgesUpdated.length >
          0 || diff.nodesMoved.length > 0;
      store.set({
        graphData: structural
          ? {
              nodes: view.elements.nodes.map(({ id }) => nodes.get(id)!),
              links: view.elements.edges.map(({ id }) => links.get(id)!),
            }
          : store.getSnapshot().graphData,
        ...accessors(),
      });
    },
    highlight(next, changed) {
      highlight = next;
      for (const id of changed) {
        const node = nodes.get(id);
        if (node !== undefined) {
          node.emphasis = nodeEmphasis(next, id);
        }
      }
      for (const link of links.values()) {
        link.emphasis = edgeEmphasis(next, link.data);
      }
      store.set({ graphData: store.getSnapshot().graphData, ...accessors() });
    },
    ...(dimensions === 2
      ? {
          setViewport(next: AdapterViewport) {
            autoFit = false;
            viewport = next;
            moveViewport(next);
          },
        }
      : {}),
    connect(listener) {
      emit = listener;
      return () => {
        emit = undefined;
      };
    },
    dispose() {
      store.close();
      nodes.clear();
      links.clear();
      methods = null;
    },
  });

  const common: ForceGraphHandlers = {
    ref: {
      get current(): ForceGraphMethodsLike | null {
        return methods;
      },
      set current(next: ForceGraphMethodsLike | null) {
        methods = adapter.disposed ? null : next;
        if (methods !== null && viewport !== undefined) {
          moveViewport(viewport);
        }
      },
    },
    nodeId: 'id',
    nodeRelSize: 1,
    // La biblioteca deduce el radio del área (2D) o del volumen (3D).
    nodeVal: ({ size, emphasis }) =>
      (emphasis === 'selected' ? size * 1.3 : size) ** dimensions,
    nodeLabel: ({ label }) => escapeHtml(label ?? ''),
    linkWidth: ({ width }) => width,
    linkCurvature: ({ curvature }) => curvature,
    linkDirectionalArrowLength: ({ directed, width }) =>
      directed ? 4 + width : 0,
    linkDirectionalArrowRelPos: 1,
    ...(simulated ? {} : { cooldownTicks: 0 }),
    onEngineStop() {
      if (autoFit && nodes.size > 0) {
        programmatic = true;
        try {
          methods?.zoomToFit(0, FIT_PADDING);
        } finally {
          programmatic = false;
        }
      }
    },
    onNodeClick(node, event) {
      emit?.({
        type: 'node-click',
        nodeId: node.id,
        additive: event.ctrlKey || event.metaKey || event.shiftKey,
      });
    },
    onNodeHover(node) {
      emit?.({ type: 'node-hover', nodeId: node?.id ?? null });
    },
    onNodeDragEnd(node) {
      autoFit = false;
      emit?.({
        type: 'node-drag-end',
        nodeId: node.id,
        position: readPosition(node),
      });
    },
    onBackgroundClick() {
      emit?.({ type: 'background-click' });
    },
  };
  const flat: Omit<ForceGraph2DHandlers, keyof ForceGraphHandlers> = {
    linkLineDash: ({ dashed }) => (dashed ? [4, 3] : null),
    nodeCanvasObjectMode: () => 'after',
    nodeCanvasObject({ label, emphasis, size, x, y }, context, scale) {
      if (label === undefined || emphasis === 'dimmed') {
        return;
      }
      context.font = `${String(12 / scale)}px sans-serif`;
      context.textAlign = 'center';
      context.textBaseline = 'top';
      context.fillStyle = TEXT[theme];
      context.fillText(label, x ?? 0, (y ?? 0) + size + 2 / scale);
    },
    onZoomEnd({ k, x, y }) {
      if (!programmatic) {
        autoFit = false;
        viewport = { x, y, zoom: k };
        emit?.({ type: 'viewport-change', viewport });
      }
    },
  };
  const handlers = { ...common, ...(dimensions === 2 ? flat : {}) };
  return extendAdapter(adapter, {
    drawing: store,
    handlers: handlers as ForceGraph2DHandlers,
    getPositions: () => ({
      nodes: Object.fromEntries(
        [...nodes.values()]
          .filter((node) => node.x !== undefined)
          .map((node) => [node.id, readPosition(node)]),
      ),
    }),
  });
}

/** Datos y props para `react-force-graph-2d`. */
export function createForceGraph2DAdapter(
  options: ForceGraphAdapterOptions = {},
): ForceGraphAdapter<ForceGraph2DHandlers> {
  return build(2, options);
}

/** Datos y props para `react-force-graph-3d`. Un layout plano queda en el plano z = 0. */
export function createForceGraph3DAdapter(
  options: ForceGraphAdapterOptions = {},
): ForceGraphAdapter {
  return build(3, options);
}
