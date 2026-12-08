import {
  createGraphView,
  type GraphView,
  type GraphViewStyle,
} from '@caeher/knowledge-graph-graph-view';
import {
  DEFAULT_VIEWPORT,
  type InteractionController,
  type InteractionProjection,
  type InteractionState,
} from '@caeher/knowledge-graph-interaction-controller';

import type { AdapterEvent, AdapterViewport, GraphAdapter } from './types.js';

export interface ConnectControllerOptions {
  readonly style?: Partial<GraphViewStyle> | undefined;
  /** Sustituye la creación de la vista, por ejemplo para añadir métricas. */
  readonly createView?:
    ((projection: InteractionProjection) => GraphView) | undefined;
  /** Devuelve `false` para impedir la acción por defecto del gesto. */
  readonly onEvent?: ((event: AdapterEvent) => boolean | void) | undefined;
}

const sameViewport = (a: AdapterViewport, b: AdapterViewport): boolean =>
  a.x === b.x && a.y === b.y && a.zoom === b.zoom;

function dispatchEvent(
  controller: InteractionController,
  event: AdapterEvent,
): void {
  switch (event.type) {
    case 'node-click':
      controller.dispatch(
        event.additive
          ? { type: 'toggle-select', nodeId: event.nodeId }
          : { type: 'select', nodeIds: [event.nodeId] },
      );
      break;
    case 'node-hover':
      controller.dispatch({ type: 'hover', nodeId: event.nodeId });
      break;
    case 'background-click':
      controller.dispatch({ type: 'clear-selection' });
      break;
    case 'node-drag-end':
      controller.setPositions({
        nodes: {
          ...controller.getSnapshot().positions.nodes,
          [event.nodeId]: event.position,
        },
      });
      break;
    case 'viewport-change':
      controller.dispatch({ type: 'set-viewport', viewport: event.viewport });
      break;
    default: {
      const _exhaustive: never = event;
      return _exhaustive;
    }
  }
}

/**
 * Une un adaptador con el controlador en ambos sentidos: dibuja su proyección y su estado, y
 * convierte los gestos en acciones. Como el estado vive en el controlador, cambiar de
 * biblioteca conserva selección, filtros y posiciones. Devuelve cómo separarlos.
 */
export function connectController(
  adapter: GraphAdapter,
  controller: InteractionController,
  options: ConnectControllerOptions = {},
): () => void {
  const createView =
    options.createView ??
    (({ snapshot, positions }: InteractionProjection): GraphView =>
      createGraphView({
        snapshot,
        positions,
        ...(options.style === undefined ? {} : { style: options.style }),
      }));
  let projection: InteractionProjection | undefined;
  let drawn: InteractionState | undefined;
  // Sin un encuadre elegido, cada adaptador ajusta el grafo a su contenedor.
  let viewport: AdapterViewport = DEFAULT_VIEWPORT;

  const draw = (state: InteractionState): void => {
    const next = controller.project();
    if (next !== projection) {
      projection = next;
      adapter.update(createView(next));
    }
    if (
      drawn === undefined ||
      drawn.selection !== state.selection ||
      drawn.hoveredNodeId !== state.hoveredNodeId ||
      drawn.highlightedNeighbors !== state.highlightedNeighbors ||
      drawn.highlightedPath !== state.highlightedPath ||
      drawn.searchResults !== state.searchResults
    ) {
      adapter.highlight({
        selected: new Set(state.selection),
        hovered: state.hoveredNodeId,
        highlighted: new Set([
          ...state.highlightedNeighbors,
          ...state.highlightedPath,
          ...state.searchResults,
        ]),
      });
    }
    drawn = state;
    if (!sameViewport(viewport, state.viewport)) {
      viewport = state.viewport;
      adapter.setViewport(viewport);
    }
  };
  draw(controller.getSnapshot());
  const stopState = controller.subscribe(draw);
  const stopEvents = adapter.subscribe((event) => {
    if (options.onEvent?.(event) === false) {
      return;
    }
    if (event.type === 'viewport-change') {
      // El usuario ya lo ve así: devolvérselo interrumpiría su gesto.
      viewport = event.viewport;
    }
    dispatchEvent(controller, event);
  });
  return () => {
    stopState();
    stopEvents();
  };
}
