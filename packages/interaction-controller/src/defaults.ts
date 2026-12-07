import type {
  InteractionFilters,
  InteractionNumericRange,
  InteractionPositions,
  InteractionState,
  InteractionViewport,
} from './types.js';

export const DEFAULT_VIEWPORT: InteractionViewport = {
  x: 0,
  y: 0,
  zoom: 1,
};

export const DEFAULT_RANGE: InteractionNumericRange = {};

export const DEFAULT_POSITIONS: InteractionPositions = {
  nodes: {},
};

export const DEFAULT_FILTERS: InteractionFilters = {
  nodeTypes: [],
  edgeTypes: [],
  communityIds: [],
  nodeIds: [],
  query: '',
  origins: [],
  weight: DEFAULT_RANGE,
  confidence: DEFAULT_RANGE,
};

export const DEFAULT_INTERACTION_STATE: InteractionState = {
  selection: [],
  hoveredNodeId: null,
  expandedNodeIds: [],
  hiddenNodeIds: [],
  filters: DEFAULT_FILTERS,
  activeCommunityId: null,
  searchResults: [],
  depth: 1,
  highlightedPath: [],
  highlightedNeighbors: [],
  viewport: DEFAULT_VIEWPORT,
  collapsedCommunityIds: [],
  communityViews: {},
  focusNodeId: null,
  showIsolatedNodes: true,
  showInterCommunityEdges: true,
  positions: DEFAULT_POSITIONS,
};

export const INTERACTION_STATE_VERSION = 1;
