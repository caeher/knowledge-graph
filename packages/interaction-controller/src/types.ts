import type {
  GraphSnapshot,
  ProvenanceOrigin,
} from '@caeher/knowledge-graph-graph-model';

export interface InteractionViewport {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

export interface InteractionNumericRange {
  readonly min?: number;
  readonly max?: number;
}

export interface InteractionFilters {
  readonly nodeTypes: readonly string[];
  readonly edgeTypes: readonly string[];
  readonly communityIds: readonly string[];
  readonly nodeIds: readonly string[];
  readonly query: string;
  readonly origins: readonly ProvenanceOrigin[];
  readonly weight: InteractionNumericRange;
  readonly confidence: InteractionNumericRange;
}

export interface InteractionNodePosition {
  readonly x: number;
  readonly y: number;
  readonly z?: number;
}

export interface InteractionPositions {
  readonly nodes: { readonly [nodeId: string]: InteractionNodePosition };
}

export interface CommunityViewSnapshot {
  readonly positions: InteractionPositions;
  readonly viewport: InteractionViewport;
}

export interface InteractionState {
  readonly selection: readonly string[];
  readonly hoveredNodeId: string | null;
  readonly expandedNodeIds: readonly string[];
  readonly hiddenNodeIds: readonly string[];
  readonly filters: InteractionFilters;
  readonly activeCommunityId: string | null;
  readonly searchResults: readonly string[];
  readonly depth: number;
  readonly highlightedPath: readonly string[];
  readonly highlightedNeighbors: readonly string[];
  readonly viewport: InteractionViewport;
  readonly collapsedCommunityIds: readonly string[];
  readonly communityViews: {
    readonly [communityId: string]: CommunityViewSnapshot;
  };
  readonly focusNodeId: string | null;
  readonly showIsolatedNodes: boolean;
  readonly showInterCommunityEdges: boolean;
  readonly positions: InteractionPositions;
}

export interface InteractionGraphCatalog {
  readonly nodeIds: ReadonlySet<string>;
  readonly communityIds: ReadonlySet<string>;
}

export interface InteractionProjection {
  readonly snapshot: GraphSnapshot;
  readonly positions: InteractionPositions;
  readonly aggregatedNodeIds: readonly string[];
}

export type InteractionAction =
  | { readonly type: 'select'; readonly nodeIds: readonly string[] }
  | { readonly type: 'toggle-select'; readonly nodeId: string }
  | { readonly type: 'clear-selection' }
  | { readonly type: 'hover'; readonly nodeId: string | null }
  | { readonly type: 'expand'; readonly nodeIds: readonly string[] }
  | { readonly type: 'collapse'; readonly nodeIds: readonly string[] }
  | { readonly type: 'hide'; readonly nodeIds: readonly string[] }
  | { readonly type: 'show'; readonly nodeIds: readonly string[] }
  | {
      readonly type: 'set-filters';
      readonly filters: Partial<InteractionFilters>;
    }
  | {
      readonly type: 'set-active-community';
      readonly communityId: string | null;
    }
  | {
      readonly type: 'set-search-results';
      readonly nodeIds: readonly string[];
    }
  | { readonly type: 'set-depth'; readonly depth: number }
  | {
      readonly type: 'highlight-path';
      readonly nodeIds: readonly string[];
    }
  | {
      readonly type: 'highlight-neighbors';
      readonly nodeIds: readonly string[];
    }
  | {
      readonly type: 'set-viewport';
      readonly viewport: Partial<InteractionViewport>;
    }
  | { readonly type: 'restore'; readonly state: InteractionState }
  | { readonly type: 'reset' }
  | {
      readonly type: 'batch';
      readonly actions: readonly InteractionAction[];
    }
  | { readonly type: 'set-positions'; readonly positions: InteractionPositions }
  | { readonly type: 'collapse-community'; readonly communityId: string }
  | { readonly type: 'expand-community'; readonly communityId: string }
  | { readonly type: 'set-focus'; readonly nodeId: string | null }
  | { readonly type: 'set-show-isolated-nodes'; readonly show: boolean }
  | {
      readonly type: 'set-show-inter-community-edges';
      readonly show: boolean;
    };

export type Unsubscribe = () => void;

export type SelectorEquals<T> = (left: T, right: T) => boolean;
