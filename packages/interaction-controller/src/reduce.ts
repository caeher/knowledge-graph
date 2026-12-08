import { communityAggregateNodeId } from './collapse.js';
import { DEFAULT_INTERACTION_STATE } from './defaults.js';
import { shallowEqual } from './equals.js';
import { addIds, removeIds, reuseIds, toggleId, uniqueSorted } from './ids.js';
import { positionsEqual } from './positions.js';
import {
  emptyFiltersIfDefault,
  mergeFilters,
  pruneInteractionState,
  reusePositions,
} from './prune.js';
import type {
  CommunityViewSnapshot,
  InteractionAction,
  InteractionGraphCatalog,
  InteractionState,
  InteractionViewport,
} from './types.js';

function mergeViewport(
  current: InteractionViewport,
  patch: Partial<InteractionViewport>,
): InteractionViewport {
  const next: InteractionViewport = {
    x: patch.x ?? current.x,
    y: patch.y ?? current.y,
    zoom: patch.zoom ?? current.zoom,
  };
  if (
    next.x === current.x &&
    next.y === current.y &&
    next.zoom === current.zoom
  ) {
    return current;
  }
  return next;
}

function withIds(
  state: InteractionState,
  field:
    | 'selection'
    | 'expandedNodeIds'
    | 'hiddenNodeIds'
    | 'searchResults'
    | 'highlightedNeighbors',
  next: readonly string[],
): InteractionState {
  const reused = reuseIds(state[field], uniqueSorted(next));
  if (reused === state[field]) {
    return state;
  }
  return { ...state, [field]: reused };
}

function omitCommunityView(
  views: InteractionState['communityViews'],
  communityId: string,
): InteractionState['communityViews'] {
  if (views[communityId] === undefined) {
    return views;
  }
  const next: { [id: string]: CommunityViewSnapshot } = {};
  for (const [id, snapshot] of Object.entries(views)) {
    if (id !== communityId) {
      next[id] = snapshot;
    }
  }
  return next;
}

/** Devuelve el mismo estado cuando la acción no cambia nada. */
export function reduceInteractionState(
  state: InteractionState,
  action: InteractionAction,
  catalog: InteractionGraphCatalog | undefined,
): InteractionState {
  const next = reduceAction(state, action, catalog);
  return shallowEqual(state, next) ? state : next;
}

function reduceAction(
  state: InteractionState,
  action: InteractionAction,
  catalog: InteractionGraphCatalog | undefined,
): InteractionState {
  switch (action.type) {
    case 'select':
      return pruneInteractionState(
        withIds(state, 'selection', action.nodeIds),
        catalog,
      );
    case 'toggle-select':
      return pruneInteractionState(
        {
          ...state,
          selection: toggleId(state.selection, action.nodeId),
        },
        catalog,
      );
    case 'clear-selection':
      return state.selection.length === 0
        ? state
        : { ...state, selection: DEFAULT_INTERACTION_STATE.selection };
    case 'hover': {
      const nodeId = action.nodeId;
      if (nodeId === state.hoveredNodeId) {
        return state;
      }
      if (
        nodeId !== null &&
        catalog !== undefined &&
        !catalog.nodeIds.has(nodeId)
      ) {
        return state.hoveredNodeId === null
          ? state
          : { ...state, hoveredNodeId: null };
      }
      return { ...state, hoveredNodeId: nodeId };
    }
    case 'expand':
      return pruneInteractionState(
        {
          ...state,
          expandedNodeIds: addIds(state.expandedNodeIds, action.nodeIds),
        },
        catalog,
      );
    case 'collapse':
      return {
        ...state,
        expandedNodeIds: removeIds(state.expandedNodeIds, action.nodeIds),
      };
    case 'hide':
      return pruneInteractionState(
        {
          ...state,
          hiddenNodeIds: addIds(state.hiddenNodeIds, action.nodeIds),
        },
        catalog,
      );
    case 'show':
      return {
        ...state,
        hiddenNodeIds: removeIds(state.hiddenNodeIds, action.nodeIds),
      };
    case 'set-filters':
      return pruneInteractionState(
        {
          ...state,
          filters: emptyFiltersIfDefault(
            mergeFilters(state.filters, action.filters),
          ),
        },
        catalog,
      );
    case 'set-active-community': {
      const communityId = action.communityId;
      if (communityId === state.activeCommunityId) {
        return state;
      }
      if (
        communityId !== null &&
        catalog !== undefined &&
        !catalog.communityIds.has(communityId)
      ) {
        return state.activeCommunityId === null
          ? state
          : { ...state, activeCommunityId: null };
      }
      return { ...state, activeCommunityId: communityId };
    }
    case 'set-search-results':
      return pruneInteractionState(
        withIds(state, 'searchResults', action.nodeIds),
        catalog,
      );
    case 'set-depth': {
      const depth = Number.isFinite(action.depth)
        ? Math.max(0, Math.floor(action.depth))
        : state.depth;
      return depth === state.depth ? state : { ...state, depth };
    }
    case 'highlight-path':
      return pruneInteractionState(
        {
          ...state,
          // Una ruta es una secuencia: su orden es parte del dato.
          highlightedPath: reuseIds(state.highlightedPath, [
            ...new Set(action.nodeIds),
          ]),
        },
        catalog,
      );
    case 'highlight-neighbors':
      return pruneInteractionState(
        withIds(state, 'highlightedNeighbors', action.nodeIds),
        catalog,
      );
    case 'set-viewport': {
      const viewport = mergeViewport(state.viewport, action.viewport);
      return viewport === state.viewport ? state : { ...state, viewport };
    }
    case 'set-positions': {
      const positions = reusePositions(state.positions, action.positions);
      return positions === state.positions ? state : { ...state, positions };
    }
    case 'collapse-community': {
      const communityId = action.communityId;
      if (state.collapsedCommunityIds.includes(communityId)) {
        return state;
      }
      if (catalog !== undefined && !catalog.communityIds.has(communityId)) {
        return state;
      }
      return {
        ...state,
        collapsedCommunityIds: addIds(state.collapsedCommunityIds, [
          communityId,
        ]),
        communityViews: {
          ...state.communityViews,
          [communityId]: {
            positions: state.positions,
            viewport: state.viewport,
          },
        },
      };
    }
    case 'expand-community': {
      const communityId = action.communityId;
      if (!state.collapsedCommunityIds.includes(communityId)) {
        return state;
      }
      const saved = state.communityViews[communityId];
      const next: InteractionState = {
        ...state,
        collapsedCommunityIds: removeIds(state.collapsedCommunityIds, [
          communityId,
        ]),
        communityViews: omitCommunityView(state.communityViews, communityId),
      };
      if (saved === undefined) {
        return next;
      }
      // Lo colocado mientras estaba contraída y que la vista guardada no
      // conocía (nodos cargados, otras comunidades contraídas) se conserva.
      const merged = {
        nodes: { ...next.positions.nodes, ...saved.positions.nodes },
      };
      delete merged.nodes[communityAggregateNodeId(communityId)];
      const positions = positionsEqual(next.positions, merged)
        ? next.positions
        : merged;
      const viewport =
        next.viewport.x === saved.viewport.x &&
        next.viewport.y === saved.viewport.y &&
        next.viewport.zoom === saved.viewport.zoom
          ? next.viewport
          : saved.viewport;
      return { ...next, positions, viewport };
    }
    case 'set-focus': {
      const nodeId = action.nodeId;
      if (nodeId === state.focusNodeId) {
        return state;
      }
      if (
        nodeId !== null &&
        catalog !== undefined &&
        !catalog.nodeIds.has(nodeId)
      ) {
        return state.focusNodeId === null
          ? state
          : { ...state, focusNodeId: null };
      }
      return { ...state, focusNodeId: nodeId };
    }
    case 'set-show-isolated-nodes':
      return action.show === state.showIsolatedNodes
        ? state
        : { ...state, showIsolatedNodes: action.show };
    case 'set-show-inter-community-edges':
      return action.show === state.showInterCommunityEdges
        ? state
        : { ...state, showInterCommunityEdges: action.show };
    case 'restore':
      return pruneInteractionState(action.state, catalog);
    case 'reset':
      return DEFAULT_INTERACTION_STATE;
    case 'batch': {
      let current = state;
      for (const nested of action.actions) {
        current = reduceInteractionState(current, nested, catalog);
      }
      return current;
    }
    default: {
      const _exhaustive: never = action;
      throw new Error(`Unhandled interaction action: ${String(_exhaustive)}`);
    }
  }
}
