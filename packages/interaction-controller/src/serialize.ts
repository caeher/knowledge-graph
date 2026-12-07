import {
  DEFAULT_INTERACTION_STATE,
  INTERACTION_STATE_VERSION,
} from './defaults.js';
import { mergeFilters } from './prune.js';
import { uniqueSorted } from './ids.js';
import type {
  InteractionFilters,
  InteractionState,
  InteractionViewport,
} from './types.js';

export interface SerializedInteractionView {
  readonly version: number;
  readonly state: InteractionState;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asStringArray(value: unknown): readonly string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return uniqueSorted(
    value.filter((item): item is string => typeof item === 'string'),
  );
}

function asNullableString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function parseViewport(value: unknown): InteractionViewport {
  if (!isRecord(value)) {
    return DEFAULT_INTERACTION_STATE.viewport;
  }
  return {
    x: typeof value.x === 'number' && Number.isFinite(value.x) ? value.x : 0,
    y: typeof value.y === 'number' && Number.isFinite(value.y) ? value.y : 0,
    zoom:
      typeof value.zoom === 'number' &&
      Number.isFinite(value.zoom) &&
      value.zoom > 0
        ? value.zoom
        : 1,
  };
}

function parseFilters(value: unknown): InteractionFilters {
  if (!isRecord(value)) {
    return DEFAULT_INTERACTION_STATE.filters;
  }
  return mergeFilters(DEFAULT_INTERACTION_STATE.filters, {
    nodeTypes: asStringArray(value.nodeTypes),
    edgeTypes: asStringArray(value.edgeTypes),
    communityIds: asStringArray(value.communityIds),
    nodeIds: asStringArray(value.nodeIds),
    query: typeof value.query === 'string' ? value.query : '',
  });
}

export function parseInteractionState(value: unknown): InteractionState {
  const record = isRecord(value) ? value : {};
  const nested = isRecord(record.state) ? record.state : record;
  const depthRaw = nested.depth;
  return {
    selection: asStringArray(nested.selection),
    hoveredNodeId: asNullableString(nested.hoveredNodeId),
    expandedNodeIds: asStringArray(nested.expandedNodeIds),
    hiddenNodeIds: asStringArray(nested.hiddenNodeIds),
    filters: parseFilters(nested.filters),
    activeCommunityId: asNullableString(nested.activeCommunityId),
    searchResults: asStringArray(nested.searchResults),
    depth:
      typeof depthRaw === 'number' && Number.isFinite(depthRaw)
        ? Math.max(0, Math.floor(depthRaw))
        : 1,
    highlightedPath: asStringArray(nested.highlightedPath),
    highlightedNeighbors: asStringArray(nested.highlightedNeighbors),
    viewport: parseViewport(nested.viewport),
  };
}

export function serializeInteractionState(state: InteractionState): string {
  const payload: SerializedInteractionView = {
    version: INTERACTION_STATE_VERSION,
    state,
  };
  return JSON.stringify(payload);
}

export function deserializeInteractionState(json: string): InteractionState {
  return parseInteractionState(JSON.parse(json) as unknown);
}
