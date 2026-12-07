import type { GraphSnapshot } from '@knowledge-graph/graph-model';

import { DEFAULT_INTERACTION_STATE } from './defaults.js';
import { shallowEqual } from './equals.js';
import { neighborIdsFor, pathIdsFor, searchNodeIds } from './highlight.js';
import { catalogFromIds } from './prune.js';
import { reduceInteractionState } from './reduce.js';
import {
  deserializeInteractionState,
  serializeInteractionState,
} from './serialize.js';
import type {
  InteractionAction,
  InteractionGraphCatalog,
  InteractionState,
  SelectorEquals,
  Unsubscribe,
} from './types.js';

export interface CreateInteractionControllerOptions {
  readonly graph?: GraphSnapshot;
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
  highlightNeighbors(nodeIds?: readonly string[]): Promise<InteractionState>;
  highlightPath(
    fromNodeId: string,
    toNodeId: string,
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
]);

function catalogFromGraph(
  snapshot: GraphSnapshot | undefined,
): InteractionGraphCatalog | undefined {
  if (snapshot === undefined) {
    return undefined;
  }
  return catalogFromIds(
    snapshot.nodes.map((node) => node.id),
    snapshot.communities.map((community) => community.id),
  );
}

export function createInteractionController(
  options: CreateInteractionControllerOptions = {},
): InteractionController {
  let graph = options.graph;
  let catalog = catalogFromGraph(graph);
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

  const notify = (): void => {
    if (batchDepth > 0) {
      pendingNotify = true;
      return;
    }
    pendingNotify = false;
    const snapshot = state;
    for (const listener of listeners) {
      listener(snapshot);
    }
    for (const subscription of selectors) {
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
    if (recordsHistory) {
      past.push(state);
      future.length = 0;
    }
    const next = reduceInteractionState(state, action, catalog);
    if (next !== state) {
      state = next;
      notify();
    }
    return state;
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
      graph = snapshot;
      catalog = catalogFromGraph(snapshot);
      const next = reduceInteractionState(
        state,
        { type: 'restore', state },
        catalog,
      );
      if (next !== state) {
        state = next;
        notify();
      }
      return state;
    },
    async highlightNeighbors(
      nodeIds?: readonly string[],
    ): Promise<InteractionState> {
      const seeds =
        nodeIds === undefined || nodeIds.length === 0
          ? state.selection
          : nodeIds;
      if (graph === undefined) {
        return apply({ type: 'highlight-neighbors', nodeIds: [] }, false);
      }
      const neighbors = await neighborIdsFor(graph, seeds, state.depth);
      return apply({ type: 'highlight-neighbors', nodeIds: neighbors }, false);
    },
    async highlightPath(
      fromNodeId: string,
      toNodeId: string,
    ): Promise<InteractionState> {
      if (graph === undefined) {
        return apply({ type: 'highlight-path', nodeIds: [] }, false);
      }
      const path = await pathIdsFor(graph, fromNodeId, toNodeId);
      return apply({ type: 'highlight-path', nodeIds: path }, false);
    },
    search(query: string): InteractionState {
      const nodeIds = graph === undefined ? [] : searchNodeIds(graph, query);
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
      const previous = past.pop();
      if (previous === undefined) {
        return state;
      }
      future.push(state);
      state = reduceInteractionState(
        previous,
        { type: 'restore', state: previous },
        catalog,
      );
      notify();
      return state;
    },
    forward(): InteractionState {
      const next = future.pop();
      if (next === undefined) {
        return state;
      }
      past.push(state);
      state = reduceInteractionState(
        next,
        { type: 'restore', state: next },
        catalog,
      );
      notify();
      return state;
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
