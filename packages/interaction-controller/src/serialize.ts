import type { ProvenanceOrigin } from '@caeher/knowledge-graph-graph-model';

import {
  DEFAULT_INTERACTION_STATE,
  INTERACTION_STATE_VERSION,
} from './defaults.js';
import { uniqueSorted } from './ids.js';
import { sanitizePositions } from './positions.js';
import { mergeFilters } from './prune.js';
import { resolveRange } from './range.js';
import type {
  CommunityViewSnapshot,
  InteractionFilters,
  InteractionNodePosition,
  InteractionPositions,
  InteractionState,
  InteractionViewport,
} from './types.js';

export interface SerializedInteractionView {
  readonly version: number;
  readonly state: InteractionState;
}

const PROVENANCE_ORIGINS: ReadonlySet<string> = new Set([
  'explicit',
  'extracted',
  'structural',
  'inferred',
  'semantic',
  'manual',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asSequence(value: unknown): readonly string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function asStringArray(value: unknown): readonly string[] {
  return uniqueSorted(asSequence(value));
}

function asOrigins(value: unknown): readonly ProvenanceOrigin[] {
  return asStringArray(value).filter((item): item is ProvenanceOrigin =>
    PROVENANCE_ORIGINS.has(item),
  );
}

function asNullableString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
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

function parsePosition(value: unknown): InteractionNodePosition | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  if (
    typeof value.x !== 'number' ||
    !Number.isFinite(value.x) ||
    typeof value.y !== 'number' ||
    !Number.isFinite(value.y)
  ) {
    return undefined;
  }
  if (value.z === undefined) {
    return { x: value.x, y: value.y };
  }
  if (typeof value.z === 'number' && Number.isFinite(value.z)) {
    return { x: value.x, y: value.y, z: value.z };
  }
  return { x: value.x, y: value.y };
}

function parsePositions(value: unknown): InteractionPositions {
  if (!isRecord(value) || !isRecord(value.nodes)) {
    return DEFAULT_INTERACTION_STATE.positions;
  }
  const nodes: { [id: string]: InteractionNodePosition } = {};
  for (const [id, position] of Object.entries(value.nodes)) {
    const parsed = parsePosition(position);
    if (parsed !== undefined) {
      nodes[id] = parsed;
    }
  }
  return sanitizePositions({ nodes });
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
    origins: asOrigins(value.origins),
    ...(isRecord(value.weight) ? { weight: resolveRange(value.weight) } : {}),
    ...(isRecord(value.confidence)
      ? { confidence: resolveRange(value.confidence) }
      : {}),
  });
}

function parseCommunityViews(
  value: unknown,
): InteractionState['communityViews'] {
  if (!isRecord(value)) {
    return DEFAULT_INTERACTION_STATE.communityViews;
  }
  const views: { [id: string]: CommunityViewSnapshot } = {};
  for (const [id, snapshot] of Object.entries(value)) {
    if (!isRecord(snapshot)) {
      continue;
    }
    views[id] = {
      positions: parsePositions(snapshot.positions),
      viewport: parseViewport(snapshot.viewport),
    };
  }
  return views;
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
    highlightedPath: asSequence(nested.highlightedPath),
    highlightedNeighbors: asStringArray(nested.highlightedNeighbors),
    viewport: parseViewport(nested.viewport),
    collapsedCommunityIds: asStringArray(nested.collapsedCommunityIds),
    communityViews: parseCommunityViews(nested.communityViews),
    focusNodeId: asNullableString(nested.focusNodeId),
    showIsolatedNodes: asBoolean(nested.showIsolatedNodes, true),
    showInterCommunityEdges: asBoolean(nested.showInterCommunityEdges, true),
    positions: parsePositions(nested.positions),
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
