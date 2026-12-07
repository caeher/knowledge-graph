import { DEFAULT_FILTERS, DEFAULT_POSITIONS } from './defaults.js';
import { uniqueSorted, reuseIds } from './ids.js';
import { positionsEqual, sanitizePositions } from './positions.js';
import { isEmptyRange, rangesEqual, resolveRange } from './range.js';
import type {
  CommunityViewSnapshot,
  InteractionFilters,
  InteractionGraphCatalog,
  InteractionState,
} from './types.js';

function pruneIds(
  previous: readonly string[],
  live: ReadonlySet<string>,
): readonly string[] {
  return reuseIds(
    previous,
    previous.filter((id) => live.has(id)),
  );
}

function pruneFilters(
  filters: InteractionFilters,
  catalog: InteractionGraphCatalog,
): InteractionFilters {
  const nodeIds = pruneIds(filters.nodeIds, catalog.nodeIds);
  const communityIds = pruneIds(filters.communityIds, catalog.communityIds);
  if (nodeIds === filters.nodeIds && communityIds === filters.communityIds) {
    return filters;
  }
  return emptyFiltersIfDefault({
    ...filters,
    communityIds,
    nodeIds,
  });
}

function pruneCommunityViews(
  views: InteractionState['communityViews'],
  live: ReadonlySet<string>,
): InteractionState['communityViews'] {
  let changed = false;
  const next: { [communityId: string]: CommunityViewSnapshot } = {};
  for (const [id, snapshot] of Object.entries(views)) {
    if (live.has(id)) {
      next[id] = snapshot;
    } else {
      changed = true;
    }
  }
  if (!changed && Object.keys(next).length === Object.keys(views).length) {
    return views;
  }
  return next;
}

export function catalogFromIds(
  nodeIds: readonly string[],
  communityIds: readonly string[] = [],
): InteractionGraphCatalog {
  return {
    nodeIds: new Set(nodeIds),
    communityIds: new Set(communityIds),
  };
}

export function pruneInteractionState(
  state: InteractionState,
  catalog: InteractionGraphCatalog | undefined,
): InteractionState {
  if (catalog === undefined) {
    return state;
  }
  const selection = pruneIds(state.selection, catalog.nodeIds);
  const expandedNodeIds = pruneIds(state.expandedNodeIds, catalog.nodeIds);
  const hiddenNodeIds = pruneIds(state.hiddenNodeIds, catalog.nodeIds);
  const searchResults = pruneIds(state.searchResults, catalog.nodeIds);
  const highlightedPath = pruneIds(state.highlightedPath, catalog.nodeIds);
  const highlightedNeighbors = pruneIds(
    state.highlightedNeighbors,
    catalog.nodeIds,
  );
  const collapsedCommunityIds = pruneIds(
    state.collapsedCommunityIds,
    catalog.communityIds,
  );
  const communityViews = pruneCommunityViews(
    state.communityViews,
    catalog.communityIds,
  );
  const filters = pruneFilters(state.filters, catalog);
  const hoveredNodeId =
    state.hoveredNodeId !== null && catalog.nodeIds.has(state.hoveredNodeId)
      ? state.hoveredNodeId
      : null;
  const focusNodeId =
    state.focusNodeId !== null && catalog.nodeIds.has(state.focusNodeId)
      ? state.focusNodeId
      : null;
  const activeCommunityId =
    state.activeCommunityId !== null &&
    catalog.communityIds.has(state.activeCommunityId)
      ? state.activeCommunityId
      : null;

  if (
    selection === state.selection &&
    expandedNodeIds === state.expandedNodeIds &&
    hiddenNodeIds === state.hiddenNodeIds &&
    searchResults === state.searchResults &&
    highlightedPath === state.highlightedPath &&
    highlightedNeighbors === state.highlightedNeighbors &&
    collapsedCommunityIds === state.collapsedCommunityIds &&
    communityViews === state.communityViews &&
    filters === state.filters &&
    hoveredNodeId === state.hoveredNodeId &&
    focusNodeId === state.focusNodeId &&
    activeCommunityId === state.activeCommunityId
  ) {
    return state;
  }

  return {
    ...state,
    selection,
    hoveredNodeId,
    expandedNodeIds,
    hiddenNodeIds,
    filters,
    activeCommunityId,
    searchResults,
    highlightedPath,
    highlightedNeighbors,
    collapsedCommunityIds,
    communityViews,
    focusNodeId,
  };
}

export function mergeFilters(
  current: InteractionFilters,
  patch: Partial<InteractionFilters>,
): InteractionFilters {
  const next: InteractionFilters = {
    nodeTypes:
      patch.nodeTypes === undefined
        ? current.nodeTypes
        : reuseIds(current.nodeTypes, uniqueSorted(patch.nodeTypes)),
    edgeTypes:
      patch.edgeTypes === undefined
        ? current.edgeTypes
        : reuseIds(current.edgeTypes, uniqueSorted(patch.edgeTypes)),
    communityIds:
      patch.communityIds === undefined
        ? current.communityIds
        : reuseIds(current.communityIds, uniqueSorted(patch.communityIds)),
    nodeIds:
      patch.nodeIds === undefined
        ? current.nodeIds
        : reuseIds(current.nodeIds, uniqueSorted(patch.nodeIds)),
    query: patch.query ?? current.query,
    origins:
      patch.origins === undefined
        ? current.origins
        : (reuseIds(
            current.origins,
            uniqueSorted(patch.origins),
          ) as InteractionFilters['origins']),
    weight:
      patch.weight === undefined
        ? current.weight
        : resolveRange(patch.weight),
    confidence:
      patch.confidence === undefined
        ? current.confidence
        : resolveRange(patch.confidence),
  };
  if (
    next.nodeTypes === current.nodeTypes &&
    next.edgeTypes === current.edgeTypes &&
    next.communityIds === current.communityIds &&
    next.nodeIds === current.nodeIds &&
    next.query === current.query &&
    next.origins === current.origins &&
    rangesEqual(next.weight, current.weight) &&
    rangesEqual(next.confidence, current.confidence)
  ) {
    return current;
  }
  return next;
}

export function emptyFiltersIfDefault(
  filters: InteractionFilters,
): InteractionFilters {
  if (
    filters.nodeTypes.length === 0 &&
    filters.edgeTypes.length === 0 &&
    filters.communityIds.length === 0 &&
    filters.nodeIds.length === 0 &&
    filters.query === '' &&
    filters.origins.length === 0 &&
    isEmptyRange(filters.weight) &&
    isEmptyRange(filters.confidence)
  ) {
    return DEFAULT_FILTERS;
  }
  return filters;
}

export function reusePositions(
  current: InteractionState['positions'],
  next: InteractionState['positions'],
): InteractionState['positions'] {
  const sanitized = sanitizePositions(next);
  if (positionsEqual(current, sanitized)) {
    return current;
  }
  return sanitized.nodes === DEFAULT_POSITIONS.nodes
    ? DEFAULT_POSITIONS
    : sanitized;
}
