import {
  createDisposables,
  createGraphAdapter,
  edgeEmphasis,
  EMPTY_HIGHLIGHT,
  extendAdapter,
  nodeEmphasis,
  nodePosition,
  type AdapterEventListener,
  type AdapterHighlight,
  type AdapterViewport,
  type GraphAdapter,
  type NodeEmphasis,
  type RenderBackend,
} from '@caeher/knowledge-graph-adapter-core';
import type {
  GraphView,
  GraphViewCommunity,
  GraphViewEdge,
  GraphViewNode,
  GraphViewStrokeStyle,
} from '@caeher/knowledge-graph-graph-view';
import { drag, type D3DragEvent } from 'd3-drag';
import { pointer, type BaseType, type Selection } from 'd3-selection';
import {
  zoom,
  zoomIdentity,
  zoomTransform,
  type D3ZoomEvent,
  type ZoomTransform,
} from 'd3-zoom';

/** Dato de un nodo. El objeto es el mismo mientras el nodo exista. */
export interface D3GraphNode {
  readonly id: string;
  x: number;
  y: number;
  z: number | undefined;
  fill: string;
  size: number;
  label: string | undefined;
  emphasis: NodeEmphasis;
  data: GraphViewNode;
}

/** Dato de una relación, con sus extremos ya resueltos. */
export interface D3GraphLink {
  readonly id: string;
  readonly source: D3GraphNode;
  readonly target: D3GraphNode;
  readonly directed: boolean;
  stroke: string;
  strokeStyle: GraphViewStrokeStyle;
  thickness: number;
  label: string | undefined;
  emphasis: ReturnType<typeof edgeEmphasis>;
  data: GraphViewEdge;
}

/** `graph`: cambiaron los datos; `highlight`: solo el énfasis; `viewport`: solo `transform`. */
export type D3RenderReason = 'graph' | 'highlight' | 'viewport';

export interface D3GraphData {
  readonly nodes: readonly D3GraphNode[];
  readonly links: readonly D3GraphLink[];
  readonly communities: readonly GraphViewCommunity[];
  /** Transformación que debe aplicarse al contenedor del dibujo. */
  readonly transform: ZoomTransform;
}

export interface D3AdapterOptions {
  /** Dibuja con SVG, Canvas o lo que se prefiera. */
  render(data: D3GraphData, reason: D3RenderReason): void;
}

export interface D3BindSurfaceOptions {
  /** En Canvas no hay un elemento por nodo: los gestos se resuelven por proximidad. */
  readonly canvas?: boolean | undefined;
}

export interface D3Adapter extends GraphAdapter {
  readonly data: D3GraphData;
  /** Claves para `selection.data()`. */
  readonly key: (datum: { readonly id: string }) => string;
  /** Conecta clic, cursor y arrastre. Puede repetirse en cada dibujo. */
  bindNodes<TElement extends Element>(
    selection: Selection<TElement, D3GraphNode, BaseType, unknown>,
  ): void;
  /** Conecta el encuadre y el clic en el fondo del `svg` o del `canvas`. */
  bindSurface<TElement extends HTMLCanvasElement | SVGSVGElement>(
    selection: Selection<TElement, unknown, BaseType, unknown>,
    options?: D3BindSurfaceOptions,
  ): void;
  /** Nodo dibujado bajo un punto del grafo. */
  nodeAt(x: number, y: number): D3GraphNode | undefined;
}

const NAMESPACE = '.knowledge-graph';
const FIT_PADDING = 60;
const MAX_FIT_ZOOM = 2;
const key = (datum: { readonly id: string }): string => datum.id;

const isAdditive = (event: MouseEvent): boolean =>
  event.ctrlKey || event.metaKey || event.shiftKey;

function readNode(view: GraphView, node: GraphViewNode) {
  const { x, y, z } = nodePosition(view, node.id);
  const visual = view.visuals.nodes[node.id];
  return {
    x,
    y,
    z,
    fill: visual?.fill ?? '#999999',
    size: visual?.size ?? 5,
    label: visual?.label,
    data: node,
  };
}

function readLink(view: GraphView, edge: GraphViewEdge) {
  const visual = view.visuals.edges[edge.id];
  return {
    stroke: visual?.stroke ?? '#cccccc',
    strokeStyle: visual?.strokeStyle ?? ('solid' as const),
    thickness: visual?.thickness ?? 1,
    label: visual?.label,
    data: edge,
  };
}

/** Prepara los datos para enlazarlos con D3 y traduce sus gestos, sin imponer el dibujo. */
export function createD3Adapter(options: D3AdapterOptions): D3Adapter {
  const nodes = new Map<string, D3GraphNode>();
  const links = new Map<string, D3GraphLink>();
  const bindings = createDisposables();
  let emit: AdapterEventListener | undefined;
  let highlight: AdapterHighlight = EMPTY_HIGHLIGHT;
  let pendingViewport: AdapterViewport | undefined;
  let moveSurface: ((viewport: AdapterViewport) => void) | undefined;
  let surfaceSize: (() => { width: number; height: number }) | undefined;
  /** Hasta que alguien elige un encuadre, el grafo se ajusta a la superficie. */
  let autoFit = true;
  let data: D3GraphData = {
    nodes: [],
    links: [],
    communities: [],
    transform: zoomIdentity,
  };
  const render = (reason: D3RenderReason): void => {
    options.render(data, reason);
  };
  const fit = (): void => {
    const size = surfaceSize?.();
    if (
      !autoFit ||
      data.nodes.length === 0 ||
      size === undefined ||
      size.width === 0 ||
      size.height === 0
    ) {
      return;
    }
    let [left, top] = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
    let [right, bottom] = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const { x, y, size: radius } of data.nodes) {
      left = Math.min(left, x - radius);
      right = Math.max(right, x + radius);
      top = Math.min(top, y - radius);
      bottom = Math.max(bottom, y + radius);
    }
    moveSurface?.({
      x: (left + right) / 2,
      y: (top + bottom) / 2,
      zoom: Math.min(
        size.width / (right - left + FIT_PADDING),
        size.height / (bottom - top + FIT_PADDING),
        MAX_FIT_ZOOM,
      ),
    });
  };
  const nodeAt = (x: number, y: number): D3GraphNode | undefined => {
    // El último se dibuja encima de los demás.
    for (let index = data.nodes.length - 1; index >= 0; index -= 1) {
      const node = data.nodes[index]!;
      if (Math.hypot(node.x - x, node.y - y) <= node.size) {
        return node;
      }
    }
    return undefined;
  };
  const emitDrag = ({ id, x, y, z }: D3GraphNode): void => {
    autoFit = false;
    emit?.({
      type: 'node-drag-end',
      nodeId: id,
      position: z === undefined ? { x, y } : { x, y, z },
    });
  };

  const backend: RenderBackend = {
    name: 'd3',
    capabilities: ['2d', 'viewport', 'node-drag'],
    apply(view) {
      const keep = new Set(view.elements.nodes.map(key));
      for (const id of nodes.keys()) {
        if (!keep.has(id)) {
          nodes.delete(id);
        }
      }
      const nextNodes = view.elements.nodes.map((node) => {
        const values = readNode(view, node);
        const existing = nodes.get(node.id);
        if (existing !== undefined) {
          return Object.assign(existing, values);
        }
        const created: D3GraphNode = {
          id: node.id,
          ...values,
          emphasis: nodeEmphasis(highlight, node.id),
        };
        nodes.set(node.id, created);
        return created;
      });
      const nextLinks = view.elements.edges.map((edge) => {
        const source = nodes.get(edge.source)!;
        const target = nodes.get(edge.target)!;
        const values = readLink(view, edge);
        const existing = links.get(edge.id);
        if (
          existing !== undefined &&
          existing.source === source &&
          existing.target === target &&
          existing.directed === edge.directed
        ) {
          return Object.assign(existing, values);
        }
        return {
          id: edge.id,
          source,
          target,
          directed: edge.directed,
          ...values,
          emphasis: edgeEmphasis(highlight, edge),
        };
      });
      links.clear();
      for (const link of nextLinks) {
        links.set(link.id, link);
      }
      data = {
        ...data,
        nodes: nextNodes,
        links: nextLinks,
        communities: view.elements.communities,
      };
      fit();
      render('graph');
    },
    highlight(next) {
      highlight = next;
      for (const node of data.nodes) {
        node.emphasis = nodeEmphasis(next, node.id);
      }
      for (const link of data.links) {
        link.emphasis = edgeEmphasis(next, link.data);
      }
      render('highlight');
    },
    setViewport(viewport) {
      autoFit = false;
      pendingViewport = viewport;
      moveSurface?.(viewport);
    },
    connect(listener) {
      emit = listener;
      return () => {
        emit = undefined;
        bindings.dispose();
      };
    },
    dispose() {
      nodes.clear();
      links.clear();
    },
  };

  const adapter = createGraphAdapter(backend);
  const extension: Omit<D3Adapter, keyof GraphAdapter> = {
    get data() {
      return data;
    },
    key,
    nodeAt,
    bindNodes(typedSelection) {
      if (adapter.disposed) {
        return;
      }
      const selection = typedSelection as unknown as Selection<
        Element,
        D3GraphNode,
        BaseType,
        unknown
      >;
      const behavior = drag<Element, D3GraphNode>()
        .on(
          'drag',
          (
            event: D3DragEvent<Element, D3GraphNode, { x: number; y: number }>,
            node,
          ) => {
            node.x = event.x;
            node.y = event.y;
            (event.subject as { moved?: boolean }).moved = true;
            render('graph');
          },
        )
        .on(
          'end',
          (
            event: D3DragEvent<Element, D3GraphNode, { moved?: boolean }>,
            node,
          ) => {
            if (event.subject.moved === true) {
              emitDrag(node);
            }
          },
        )
        .subject((_event, node) => ({ x: node.x, y: node.y }));
      selection
        .on(`click${NAMESPACE}`, (event: MouseEvent, node: D3GraphNode) => {
          event.stopPropagation();
          emit?.({
            type: 'node-click',
            nodeId: node.id,
            additive: isAdditive(event),
          });
        })
        .on(`pointerenter${NAMESPACE}`, (_event, node) => {
          emit?.({ type: 'node-hover', nodeId: node.id });
        })
        .on(`pointerleave${NAMESPACE}`, () => {
          emit?.({ type: 'node-hover', nodeId: null });
        });
      behavior(selection);
      bindings.add(() => {
        selection.on(NAMESPACE, null).on('.drag', null);
      });
    },
    bindSurface(selection, surfaceOptions = {}) {
      const surface = selection.node();
      if (adapter.disposed || surface === null) {
        return;
      }
      bindSurface(surface, selection as never, surfaceOptions.canvas === true);
    },
  };

  const bindSurface = (
    surface: HTMLCanvasElement | SVGSVGElement,
    selection: Selection<
      HTMLCanvasElement | SVGSVGElement,
      unknown,
      BaseType,
      unknown
    >,
    canvas: boolean,
  ): void => {
    const center = () => {
      const { width, height } = surface.getBoundingClientRect();
      return { x: width / 2, y: height / 2 };
    };
    const toGraph = (event: unknown): { x: number; y: number } => {
      const [x, y] = zoomTransform(surface).invert(pointer(event, surface));
      return { x, y };
    };
    const hit = (event: unknown): D3GraphNode | undefined => {
      const { x, y } = toGraph(event);
      return canvas ? nodeAt(x, y) : undefined;
    };
    let programmatic = false;
    const zooming = zoom<HTMLCanvasElement | SVGSVGElement, unknown>()
      .extent(() => {
        const { x, y } = center();
        return [
          [0, 0],
          [x * 2, y * 2],
        ];
      })
      .filter(
        (event: MouseEvent) =>
          (!event.ctrlKey || event.type === 'wheel') &&
          event.button === 0 &&
          (event.type === 'wheel' || hit(event) === undefined),
      )
      .on('zoom', (event: D3ZoomEvent<Element, unknown>) => {
        data = { ...data, transform: event.transform };
        render('viewport');
      })
      .on('end', (event: D3ZoomEvent<Element, unknown>) => {
        if (programmatic) {
          return;
        }
        autoFit = false;
        const { x, y } = center();
        const [graphX, graphY] = event.transform.invert([x, y]);
        emit?.({
          type: 'viewport-change',
          viewport: { x: graphX, y: graphY, zoom: event.transform.k },
        });
      });
    moveSurface = ({ x, y, zoom: scale }) => {
      const middle = center();
      programmatic = true;
      try {
        zooming.transform(
          selection,
          zoomIdentity
            .translate(middle.x, middle.y)
            .scale(scale)
            .translate(-x, -y),
        );
      } finally {
        programmatic = false;
      }
    };

    surfaceSize = () => surface.getBoundingClientRect();
    const observer =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(fit);
    observer?.observe(surface);

    let hovered: string | null = null;
    let dragged: D3GraphNode | undefined;
    selection.call(zooming);
    if (canvas) {
      const dragging = drag<HTMLCanvasElement | SVGSVGElement, unknown>()
        .container(() => surface)
        .filter(
          (event: MouseEvent) =>
            !event.ctrlKey && event.button === 0 && hit(event) !== undefined,
        )
        .subject((event: { sourceEvent: unknown }) => {
          const node = hit(event.sourceEvent);
          const [x, y] =
            node === undefined
              ? [0, 0]
              : zoomTransform(surface).apply([node.x, node.y]);
          return { node, x, y };
        })
        .on(
          'drag',
          (
            event: D3DragEvent<
              Element,
              unknown,
              { node: D3GraphNode | undefined }
            >,
          ) => {
            dragged = event.subject.node;
            if (dragged !== undefined) {
              const [x, y] = zoomTransform(surface).invert([event.x, event.y]);
              dragged.x = x;
              dragged.y = y;
              render('graph');
            }
          },
        )
        .on('end', () => {
          if (dragged !== undefined) {
            emitDrag(dragged);
            dragged = undefined;
          }
        });
      selection.call(dragging);
      selection.on(`pointermove${NAMESPACE}`, (event: PointerEvent) => {
        const next = hit(event)?.id ?? null;
        if (next !== hovered) {
          hovered = next;
          emit?.({ type: 'node-hover', nodeId: next });
        }
      });
    }
    selection.on(`click${NAMESPACE}`, (event: MouseEvent) => {
      const node = hit(event);
      emit?.(
        node === undefined
          ? { type: 'background-click' }
          : {
              type: 'node-click',
              nodeId: node.id,
              additive: isAdditive(event),
            },
      );
    });
    bindings.add(() => {
      moveSurface = undefined;
      surfaceSize = undefined;
      observer?.disconnect();
      selection.on(NAMESPACE, null).on('.zoom', null).on('.drag', null);
    });
    if (pendingViewport === undefined) {
      fit();
    } else {
      moveSurface(pendingViewport);
    }
  };

  return extendAdapter(adapter, extension);
}
