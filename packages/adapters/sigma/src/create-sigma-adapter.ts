import {
  createDisposables,
  createGraphAdapter,
  debounce,
  edgeEmphasis,
  EMPTY_HIGHLIGHT,
  extendAdapter,
  nodeEmphasis,
  nodePosition,
  type AdapterEventListener,
  type AdapterHighlight,
  type AdapterViewport,
  type GraphAdapter,
  type RenderBackend,
} from '@caeher/knowledge-graph-adapter-core';
import {
  applyViewDiff,
  type GraphologyEdgeAttributes,
  type GraphologyNodeAttributes,
  type ViewGraph,
} from '@caeher/knowledge-graph-adapter-graphology';
import type {
  GraphView,
  GraphViewTheme,
} from '@caeher/knowledge-graph-graph-view';
import EdgeCurveProgram, { EdgeCurvedArrowProgram } from '@sigma/edge-curve';
import { MultiGraph } from 'graphology';
import Sigma from 'sigma';
import type { Settings } from 'sigma/settings';

import { edgeShapes } from './curvature.js';

const VIEWPORT_DEBOUNCE_MS = 150;

const DIMMED: Record<GraphViewTheme, string> = {
  light: '#e2e5ea',
  dark: '#343a46',
};

export type SigmaSettings = Partial<
  Settings<GraphologyNodeAttributes, GraphologyEdgeAttributes>
>;

export type SigmaRenderer = Sigma<
  GraphologyNodeAttributes,
  GraphologyEdgeAttributes
>;

export interface SigmaAdapterOptions {
  /**
   * Ajustes de Sigma. Sus `nodeReducer` y `edgeReducer` se aplican después de los del
   * adaptador.
   */
  readonly settings?: SigmaSettings | undefined;
  /** Permite mover nodos con el ratón. Por defecto `true`. */
  readonly draggable?: boolean | undefined;
}

export interface SigmaAdapter extends GraphAdapter {
  /** Instancia de Sigma, para lo que no cubre el adaptador. */
  readonly renderer: SigmaRenderer;
}

/** Los programas aceptan cualquier atributo, pero sus tipos son invariantes. */
const CURVED_PROGRAMS = {
  curved: EdgeCurveProgram,
  curvedArrow: EdgeCurvedArrowProgram,
} as unknown as NonNullable<SigmaSettings['edgeProgramClasses']>;

interface PointerEventLike {
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly shiftKey?: boolean;
}

const isAdditive = (event: PointerEventLike): boolean =>
  event.ctrlKey === true || event.metaKey === true || event.shiftKey === true;

/** En Sigma el eje vertical crece hacia arriba. */
function withUpwardY(view: GraphView): GraphView {
  return {
    ...view,
    positions: {
      nodes: Object.fromEntries(
        view.elements.nodes.map(({ id }) => {
          const position = nodePosition(view, id);
          return [id, { ...position, y: -position.y }];
        }),
      ),
    },
  };
}

/** Dibuja la vista con WebGL dentro de `container`, que debe tener alto y ancho. */
export function createSigmaAdapter(
  container: HTMLElement,
  options: SigmaAdapterOptions = {},
): SigmaAdapter {
  const settings = options.settings ?? {};
  const draggable = options.draggable ?? true;
  const graph: ViewGraph = new MultiGraph();
  let highlight: AdapterHighlight = EMPTY_HIGHLIGHT;
  let theme: GraphViewTheme = 'light';

  const renderer: SigmaRenderer = new Sigma<
    GraphologyNodeAttributes,
    GraphologyEdgeAttributes
  >(graph, container, {
    defaultEdgeType: 'line',
    zIndex: true,
    renderEdgeLabels: true,
    ...settings,
    edgeProgramClasses: {
      ...CURVED_PROGRAMS,
      ...settings.edgeProgramClasses,
    },
    nodeReducer(id, data) {
      const emphasis = nodeEmphasis(highlight, id);
      const reduced =
        emphasis === 'dimmed'
          ? { ...data, color: DIMMED[theme], label: null, zIndex: 0 }
          : emphasis === 'normal'
            ? { ...data, zIndex: 1 }
            : {
                ...data,
                zIndex: 2,
                forceLabel: true,
                highlighted: emphasis !== 'highlighted',
                size: emphasis === 'selected' ? data.size * 1.3 : data.size,
              };
      return settings.nodeReducer?.(id, reduced as typeof data) ?? reduced;
    },
    edgeReducer(id, data) {
      const emphasis = edgeEmphasis(highlight, {
        source: graph.source(id),
        target: graph.target(id),
      });
      const reduced =
        emphasis === 'dimmed'
          ? { ...data, color: DIMMED[theme], label: null, zIndex: 0 }
          : { ...data, zIndex: emphasis === 'highlighted' ? 2 : 1 };
      return settings.edgeReducer?.(id, reduced as typeof data) ?? reduced;
    },
  });

  const center = () => {
    const { width, height } = renderer.getDimensions();
    return { x: width / 2, y: height / 2 };
  };
  const pixelsPerUnit = (): number => {
    const origin = renderer.graphToViewport({ x: 0, y: 0 });
    const unit = renderer.graphToViewport({ x: 1, y: 0 });
    return Math.hypot(unit.x - origin.x, unit.y - origin.y);
  };
  /** Sigma escala el grafo a sus límites: con un encuadre elegido, no deben cambiar. */
  const freezeScale = (): void => {
    if (renderer.getCustomBBox() === null && graph.order > 0) {
      renderer.setCustomBBox(renderer.getBBox());
    }
  };
  const readViewport = (): AdapterViewport => {
    const { x, y } = renderer.viewportToGraph(center());
    return { x, y: -y, zoom: pixelsPerUnit() };
  };

  const connectDrag = (
    emit: AdapterEventListener,
    disposables: ReturnType<typeof createDisposables>,
  ): void => {
    let dragged: string | undefined;
    let moved = false;
    const captor = renderer.getMouseCaptor();
    const onDown = ({ node }: { node: string }): void => {
      dragged = node;
      moved = false;
      // Sin fijar los límites, arrastrar un nodo cambiaría la escala de todo el grafo.
      freezeScale();
    };
    const onMove = (event: {
      x: number;
      y: number;
      preventSigmaDefault(): void;
      original: Event;
    }): void => {
      if (dragged === undefined || !graph.hasNode(dragged)) {
        return;
      }
      const { x, y } = renderer.viewportToGraph(event);
      moved = true;
      graph.mergeNodeAttributes(dragged, { x, y });
      event.preventSigmaDefault();
      event.original.preventDefault();
      event.original.stopPropagation();
    };
    const onUp = (): void => {
      const nodeId = dragged;
      dragged = undefined;
      if (nodeId === undefined || !moved || !graph.hasNode(nodeId)) {
        return;
      }
      const { x, y, z } = graph.getNodeAttributes(nodeId);
      emit({
        type: 'node-drag-end',
        nodeId,
        position: z === undefined ? { x, y: -y } : { x, y: -y, z },
      });
    };
    renderer.on('downNode', onDown);
    captor.on('mousemovebody', onMove);
    captor.on('mouseup', onUp);
    disposables.add(() => {
      renderer.removeListener('downNode', onDown);
      captor.removeListener('mousemovebody', onMove);
      captor.removeListener('mouseup', onUp);
    });
  };

  const backend: RenderBackend = {
    name: 'sigma',
    capabilities: [
      '2d',
      'viewport',
      ...(draggable ? ['node-drag' as const] : []),
    ],
    apply(view, diff) {
      const touched = new Set(diff.nodesAdded);
      for (const id of [...diff.edgesRemoved, ...diff.edgesUpdated]) {
        if (graph.hasEdge(id)) {
          touched.add(graph.source(id));
          touched.add(graph.target(id));
        }
      }
      theme = view.style.theme;
      applyViewDiff(graph, withUpwardY(view), diff);
      for (const id of [...diff.edgesAdded, ...diff.edgesUpdated]) {
        touched.add(graph.source(id));
        touched.add(graph.target(id));
      }
      for (const [id, shape] of edgeShapes(graph, touched)) {
        const current = graph.getEdgeAttributes(id);
        if (
          current['type'] !== shape.type ||
          current['curvature'] !== shape.curvature
        ) {
          graph.mergeEdgeAttributes(id, { ...shape });
        }
      }
    },
    highlight(next, changed) {
      highlight = next;
      const nodes = [...changed].filter((id) => graph.hasNode(id));
      const edges = new Set(nodes.flatMap((id) => graph.edges(id)));
      // Solo se recalcula el aspecto: ni el grafo ni sus índices cambian.
      renderer.refresh({
        partialGraph: { nodes, edges: [...edges] },
        skipIndexation: true,
      });
    },
    setViewport({ x, y, zoom }) {
      // Las coordenadas dependen de los límites del último dibujo.
      renderer.refresh();
      freezeScale();
      const camera = renderer.getCamera();
      const target = renderer.viewportToFramedGraph(
        renderer.graphToViewport({ x, y: -y }),
      );
      camera.setState({
        x: target.x,
        y: target.y,
        ratio: (camera.getState().ratio * pixelsPerUnit()) / zoom,
      });
    },
    connect(emit) {
      const disposables = createDisposables();
      const onClickNode = ({
        node,
        event,
      }: {
        node: string;
        event: { original: Event };
      }): void => {
        emit({
          type: 'node-click',
          nodeId: node,
          additive: isAdditive(event.original as PointerEventLike),
        });
      };
      const onEnter = ({ node }: { node: string }): void => {
        emit({ type: 'node-hover', nodeId: node });
      };
      const onLeave = (): void => {
        emit({ type: 'node-hover', nodeId: null });
      };
      const onStage = (): void => {
        emit({ type: 'background-click' });
      };
      renderer.on('clickNode', onClickNode);
      renderer.on('enterNode', onEnter);
      renderer.on('leaveNode', onLeave);
      renderer.on('clickStage', onStage);
      const camera = renderer.getCamera();
      const emitViewport = debounce(() => {
        emit({ type: 'viewport-change', viewport: readViewport() });
      }, VIEWPORT_DEBOUNCE_MS);
      const onCamera = (): void => {
        freezeScale();
        emitViewport(undefined);
      };
      camera.on('updated', onCamera);
      disposables.add(() => {
        renderer.removeListener('clickNode', onClickNode);
        renderer.removeListener('enterNode', onEnter);
        renderer.removeListener('leaveNode', onLeave);
        renderer.removeListener('clickStage', onStage);
        camera.removeListener('updated', onCamera);
        emitViewport.cancel();
      });
      if (draggable) {
        connectDrag(emit, disposables);
      }
      return disposables.dispose;
    },
    dispose() {
      renderer.kill();
      graph.clear();
    },
  };
  return extendAdapter(createGraphAdapter(backend), { renderer });
}
