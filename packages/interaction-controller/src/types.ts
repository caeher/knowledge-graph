export interface InteractionViewport {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

export interface InteractionFilters {
  readonly nodeTypes: readonly string[];
  readonly edgeTypes: readonly string[];
  readonly communityIds: readonly string[];
  readonly nodeIds: readonly string[];
  readonly query: string;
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
}

export interface InteractionGraphCatalog {
  readonly nodeIds: ReadonlySet<string>;
  readonly communityIds: ReadonlySet<string>;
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
    };

export type Unsubscribe = () => void;

export type SelectorEquals<T> = (left: T, right: T) => boolean;
