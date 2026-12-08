import type {
  Community,
  GraphSnapshot,
} from '@caeher/knowledge-graph-graph-model';
import {
  createSnapshotGraphQuerySource,
  expandNeighborhood,
  type GraphQuerySource,
} from '@caeher/knowledge-graph-query-engine';

import { DEFAULT_INTERACTION_STATE } from './defaults.js';
import { shallowEqual } from './equals.js';
import { neighborIdsFor, pathIdsFor, searchNodeIds } from './highlight.js';
import { projectVisibleGraph } from './projection.js';
import { catalogFromIds, reusePositions } from './prune.js';
import { reduceInteractionState } from './reduce.js';
import {
  deserializeInteractionState,
  serializeInteractionState,
} from './serialize.js';
import type {
  InteractionAction,
  InteractionGraphCatalog,
  InteractionPositions,
  InteractionProjection,
  InteractionState,
  SelectorEquals,
  Unsubscribe,
} from './types.js';
import {
  emptyWorkingGraph,
  mergeWorkingGraph,
  workingGraphFromSnapshot,
  workingGraphToSnapshot,
  type WorkingGraph,
} from './working-graph.js';

export interface CreateInteractionControllerOptions {
  readonly graph?: GraphSnapshot;
  readonly source?: GraphQuerySource;
  readonly initialState?: InteractionState;
}

export interface InteractionController {
  getSnapshot(): InteractionState;
  subscribe(listener: (state: InteractionState) => void): Unsubscribe;
  select<T>(
    selector: (state: InteractionState) => T,
    listener: (value: T) => void,
    equals?: SelectorEquals<T>,
  ): Unsubscribe;
  dispatch(action: InteractionAction): InteractionState;
  batch(actions: readonly InteractionAction[]): InteractionState;
  setGraph(snapshot: GraphSnapshot | undefined): InteractionState;
  setSource(source: GraphQuerySource | undefined): void;
  /** Conserva su identidad mientras no cambie lo que se ve. */
  project(): InteractionProjection;
  collapseCommunity(communityId: string): InteractionState;
  expandCommunity(communityId: string): InteractionState;
  setPositions(positions: InteractionPositions): InteractionState;
  loadNeighbors(
    nodeIds?: readonly string[],
    options?: InteractionRequestOptions,
  ): Promise<InteractionState>;
  highlightNeighbors(
    nodeIds?: readonly string[],
    options?: InteractionRequestOptions,
  ): Promise<InteractionState>;
  highlightPath(
    fromNodeId: string,
    toNodeId: string,
    options?: InteractionRequestOptions,
  ): Promise<InteractionState>;
  search(query: string): InteractionState;
  back(): InteractionState;
  forward(): InteractionState;
  serialize(): string;
  restore(json: string): InteractionState;
}

const NAVIGATION_TYPES: ReadonlySet<InteractionAction['type']> = new Set([
  'select',
  'toggle-select',
  'clear-selection',
  'expand',
  'collapse',
  'set-active-community',
  'set-depth',
  'set-viewport',
  'collapse-community',
  'expand-community',
  'set-focus',
  'restore',
  'reset',
]);

const MAX_HISTORY = 100;

/** Lo único que lee la proyección: pasar el cursor o seleccionar no la cambia. */
const PROJECTION_FIELDS = [
  'filters',
  'hiddenNodeIds',
  'collapsedCommunityIds',
  'focusNodeId',
  'depth',
  'expandedNodeIds',
  'showIsolatedNodes',
  'showInterCommunityEdges',
  'positions',
] as const satisfies readonly (keyof InteractionState)[];

export interface InteractionRequestOptions {
  /** Si se aborta, la respuesta se descarta sin tocar el estado. */
  readonly signal?: AbortSignal | undefined;
}

function catalogFromWorking(
  working: WorkingGraph,
  complete: boolean,
): InteractionGraphCatalog | undefined {
  if (!complete) {
    return undefined;
  }
  return catalogFromIds(
    [...working.nodes.keys()],
    [...working.communities.keys()],
  );
}

export function createInteractionController(
  options: CreateInteractionControllerOptions = {},
): InteractionController {
  let graph = options.graph;
  let source = options.source;
  let completeSnapshot = options.graph !== undefined;
  let working =
    options.graph === undefined
      ? emptyWorkingGraph()
      : workingGraphFromSnapshot(options.graph);
  let catalog = catalogFromWorking(working, completeSnapshot);
  let state = options.initialState ?? DEFAULT_INTERACTION_STATE;
  if (catalog !== undefined) {
    state = reduceInteractionState(state, { type: 'restore', state }, catalog);
  }

  const listeners = new Set<(snapshot: InteractionState) => void>();
  const selectors = new Set<{
    readonly selector: (snapshot: InteractionState) => unknown;
    readonly listener: (value: unknown) => void;
    readonly equals: SelectorEquals<unknown>;
    last: unknown;
  }>();

  let batchDepth = 0;
  let pendingNotify = false;
  const past: InteractionState[] = [];
  const future: InteractionState[] = [];
  let movingViewport = false;
  // Identifican la última petición para descartar respuestas tardías.
  let graphEpoch = 0;
  let projectionEpoch = 0;
  let neighborsRequest = 0;
  let pathRequest = 0;
  let projected:
    | {
        readonly epoch: number;
        readonly state: InteractionState;
        readonly projection: InteractionProjection;
      }
    | undefined;

  const notify = (): void => {
    if (batchDepth > 0) {
      pendingNotify = true;
      return;
    }
    pendingNotify = false;
    const snapshot = state;
    // Si un oyente cambia el estado, ese aviso ya llegó a todos: seguir con
    // este entregaría un valor antiguo después del nuevo.
    for (const listener of listeners) {
      if (state !== snapshot) {
        return;
      }
      listener(snapshot);
    }
    for (const subscription of selectors) {
      if (state !== snapshot) {
        return;
      }
      const next = subscription.selector(snapshot);
      if (!subscription.equals(subscription.last, next)) {
        subscription.last = next;
        subscription.listener(next);
      }
    }
  };

  const apply = (
    action: InteractionAction,
    recordHistory: boolean,
  ): InteractionState => {
    const recordsHistory =
      recordHistory &&
      (NAVIGATION_TYPES.has(action.type) ||
        (action.type === 'batch' &&
          action.actions.some((nested) => NAVIGATION_TYPES.has(nested.type))));
    const next = reduceInteractionState(state, action, catalog);
    if (next !== state) {
      if (recordsHistory) {
        // Un arrastre emite muchos encuadres seguidos: cuentan como un paso.
        const isViewport = action.type === 'set-viewport';
        if (!isViewport || !movingViewport) {
          past.push(state);
          past.splice(0, past.length - MAX_HISTORY);
        }
        movingViewport = isViewport;
        future.length = 0;
      }
      state = next;
      notify();
    }
    return state;
  };

  /** El grafo cambió: el estado estrena referencia aunque sus valores no varíen. */
  const graphChanged = (): InteractionState => {
    projectionEpoch += 1;
    state = {
      ...reduceInteractionState(state, { type: 'restore', state }, catalog),
    };
    notify();
    return state;
  };

  /** Las posiciones vienen del layout y no se deshacen al navegar. */
  const travel = (
    from: InteractionState[],
    to: InteractionState[],
  ): InteractionState => {
    const target = from.pop();
    if (target === undefined) {
      return state;
    }
    to.push(state);
    movingViewport = false;
    const nodes = { ...target.positions.nodes, ...state.positions.nodes };
    state = reduceInteractionState(
      state,
      {
        type: 'restore',
        state: {
          ...target,
          hoveredNodeId: state.hoveredNodeId,
          positions: reusePositions(state.positions, { nodes }),
        },
      },
      catalog,
    );
    notify();
    return state;
  };

  const resolveSource = (): GraphQuerySource | undefined => {
    if (source !== undefined) {
      return source;
    }
    if (graph !== undefined) {
      return createSnapshotGraphQuerySource({ snapshot: graph });
    }
    if (working.nodes.size > 0) {
      return createSnapshotGraphQuerySource({
        snapshot: workingGraphToSnapshot(working),
      });
    }
    return undefined;
  };

  const controller: InteractionController = {
    getSnapshot(): InteractionState {
      return state;
    },
    subscribe(listener: (snapshot: InteractionState) => void): Unsubscribe {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    select<T>(
      selector: (snapshot: InteractionState) => T,
      listener: (value: T) => void,
      equals: SelectorEquals<T> = shallowEqual,
    ): Unsubscribe {
      const subscription = {
        selector,
        listener: listener as (value: unknown) => void,
        equals: equals as SelectorEquals<unknown>,
        last: selector(state),
      };
      selectors.add(subscription);
      return () => {
        selectors.delete(subscription);
      };
    },
    dispatch(action: InteractionAction): InteractionState {
      return apply(action, true);
    },
    batch(actions: readonly InteractionAction[]): InteractionState {
      batchDepth += 1;
      try {
        return apply({ type: 'batch', actions }, true);
      } finally {
        batchDepth -= 1;
        if (batchDepth === 0 && pendingNotify) {
          notify();
        }
      }
    },
    setGraph(snapshot: GraphSnapshot | undefined): InteractionState {
      if (snapshot === graph && snapshot !== undefined) {
        return state;
      }
      graphEpoch += 1;
      graph = snapshot;
      completeSnapshot = snapshot !== undefined;
      working =
        snapshot === undefined
          ? emptyWorkingGraph()
          : workingGraphFromSnapshot(snapshot);
      catalog = catalogFromWorking(working, completeSnapshot);
      return graphChanged();
    },
    setSource(nextSource: GraphQuerySource | undefined): void {
      if (nextSource === source) {
        return;
      }
      graphEpoch += 1;
      source = nextSource;
      // Lo cargado bajo demanda pertenecía al origen anterior.
      if (!completeSnapshot && working.nodes.size > 0) {
        working = emptyWorkingGraph();
        graphChanged();
      }
    },
    project(): InteractionProjection {
      const current = projected;
      if (
        current === undefined ||
        current.epoch !== projectionEpoch ||
        PROJECTION_FIELDS.some((field) => current.state[field] !== state[field])
      ) {
        const projection = projectVisibleGraph(
          workingGraphToSnapshot(working),
          state,
        );
        projected = { epoch: projectionEpoch, state, projection };
        return projection;
      }
      return current.projection;
    },
    collapseCommunity(communityId: string): InteractionState {
      return apply({ type: 'collapse-community', communityId }, true);
    },
    expandCommunity(communityId: string): InteractionState {
      return apply({ type: 'expand-community', communityId }, true);
    },
    setPositions(positions: InteractionPositions): InteractionState {
      return apply({ type: 'set-positions', positions }, false);
    },
    async loadNeighbors(
      nodeIds?: readonly string[],
      options: InteractionRequestOptions = {},
    ): Promise<InteractionState> {
      const querySource = resolveSource();
      const seeds =
        nodeIds === undefined || nodeIds.length === 0
          ? state.focusNodeId !== null
            ? [state.focusNodeId]
            : state.selection
          : nodeIds;
      if (querySource === undefined || seeds.length === 0 || state.depth <= 0) {
        return state;
      }
      const epoch = graphEpoch;
      const neighborhood = await expandNeighborhood(querySource, {
        nodeIds: seeds,
        depth: state.depth,
        direction: 'both',
        edgeTypes:
          state.filters.edgeTypes.length > 0
            ? state.filters.edgeTypes
            : undefined,
      });
      const communities: Community[] = [];
      for (const communityId of [
        ...state.filters.communityIds,
        ...state.collapsedCommunityIds,
        ...(state.activeCommunityId === null ? [] : [state.activeCommunityId]),
      ]) {
        const community = await querySource.getCommunity?.(communityId);
        if (community !== undefined) {
          communities.push(community);
        }
      }
      if (epoch !== graphEpoch || options.signal?.aborted === true) {
        return state;
      }
      mergeWorkingGraph(
        working,
        neighborhood.nodes,
        neighborhood.edges,
        communities,
      );
      if (completeSnapshot) {
        catalog = catalogFromWorking(working, true);
      }
      return graphChanged();
    },
    async highlightNeighbors(
      nodeIds?: readonly string[],
      options: InteractionRequestOptions = {},
    ): Promise<InteractionState> {
      const seeds =
        nodeIds === undefined || nodeIds.length === 0
          ? state.selection
          : nodeIds;
      const querySource = resolveSource();
      neighborsRequest += 1;
      const request = neighborsRequest;
      const epoch = graphEpoch;
      if (querySource === undefined) {
        return apply({ type: 'highlight-neighbors', nodeIds: [] }, false);
      }
      const neighbors = await neighborIdsFor(querySource, seeds, state.depth);
      if (
        request !== neighborsRequest ||
        epoch !== graphEpoch ||
        options.signal?.aborted === true
      ) {
        return state;
      }
      return apply({ type: 'highlight-neighbors', nodeIds: neighbors }, false);
    },
    async highlightPath(
      fromNodeId: string,
      toNodeId: string,
      options: InteractionRequestOptions = {},
    ): Promise<InteractionState> {
      const querySource = resolveSource();
      pathRequest += 1;
      const request = pathRequest;
      const epoch = graphEpoch;
      if (querySource === undefined) {
        return apply({ type: 'highlight-path', nodeIds: [] }, false);
      }
      const path = await pathIdsFor(querySource, fromNodeId, toNodeId);
      if (
        request !== pathRequest ||
        epoch !== graphEpoch ||
        options.signal?.aborted === true
      ) {
        return state;
      }
      return apply({ type: 'highlight-path', nodeIds: path }, false);
    },
    search(query: string): InteractionState {
      const overlay = workingGraphToSnapshot(working);
      const nodeIds = searchNodeIds(overlay, query);
      return apply(
        {
          type: 'batch',
          actions: [
            { type: 'set-filters', filters: { query } },
            { type: 'set-search-results', nodeIds },
          ],
        },
        false,
      );
    },
    back(): InteractionState {
      return travel(past, future);
    },
    forward(): InteractionState {
      return travel(future, past);
    },
    serialize(): string {
      return serializeInteractionState(state);
    },
    restore(json: string): InteractionState {
      return apply(
        { type: 'restore', state: deserializeInteractionState(json) },
        true,
      );
    },
  };

  return controller;
}
