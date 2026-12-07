import { DEFAULT_INTERACTION_STATE } from './defaults.js';
import { addIds, removeIds, reuseIds, toggleId, uniqueSorted } from './ids.js';
import {
  emptyFiltersIfDefault,
  mergeFilters,
  pruneInteractionState,
} from './prune.js';
import type {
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
    | 'highlightedPath'
    | 'highlightedNeighbors',
  next: readonly string[],
): InteractionState {
  const reused = reuseIds(state[field], uniqueSorted(next));
  if (reused === state[field]) {
    return state;
  }
  return { ...state, [field]: reused };
}

export function reduceInteractionState(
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
        withIds(state, 'highlightedPath', action.nodeIds),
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
