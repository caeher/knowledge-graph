import type { JsonObject } from '@caeher/knowledge-graph-graph-model';

import { resolveStyle } from './style.js';
import type {
  GraphView,
  GraphViewEdgeVisual,
  GraphViewJson,
  GraphViewNodeVisual,
  GraphViewPosition,
  GraphViewStrokeStyle,
  GraphViewStyle,
} from './types.js';

export function serializeGraphView(view: GraphView): string {
  return JSON.stringify(view);
}

export function graphViewToJson(view: GraphView): GraphViewJson {
  return JSON.parse(JSON.stringify(view)) as JsonObject;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function expectString(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw new TypeError(`Graph view JSON missing string field ${field}.`);
  }
  return value;
}

function expectNumber(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`Graph view JSON missing finite number ${field}.`);
  }
  return value;
}

function expectArray(value: unknown, field: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new TypeError(`Graph view JSON missing array field ${field}.`);
  }
  return value;
}

function parseNode(value: unknown): GraphView['elements']['nodes'][number] {
  if (!isRecord(value)) {
    throw new TypeError('Graph view JSON node must be an object.');
  }
  const metricsRecord = isRecord(value.metrics) ? value.metrics : {};
  const metrics: { [key: string]: number } = {};
  for (const [key, metric] of Object.entries(metricsRecord)) {
    if (typeof metric === 'number' && Number.isFinite(metric)) {
      metrics[key] = metric;
    }
  }
  const base = {
    id: expectString(value.id, 'node.id'),
    type: expectString(value.type, 'node.type'),
    label: expectString(value.label, 'node.label'),
    weight: expectNumber(value.weight, 'node.weight'),
    metrics,
  };
  if (typeof value.communityId === 'string') {
    return { ...base, communityId: value.communityId };
  }
  return base;
}

function parseEdge(value: unknown): GraphView['elements']['edges'][number] {
  if (!isRecord(value)) {
    throw new TypeError('Graph view JSON edge must be an object.');
  }
  return {
    id: expectString(value.id, 'edge.id'),
    source: expectString(value.source, 'edge.source'),
    target: expectString(value.target, 'edge.target'),
    type: expectString(value.type, 'edge.type'),
    weight: expectNumber(value.weight, 'edge.weight'),
    directed: value.directed === true,
  };
}

function parseCommunity(
  value: unknown,
): GraphView['elements']['communities'][number] {
  if (!isRecord(value)) {
    throw new TypeError('Graph view JSON community must be an object.');
  }
  const memberNodeIds = expectArray(
    value.memberNodeIds,
    'community.memberNodeIds',
  ).filter((id): id is string => typeof id === 'string');
  const base = {
    id: expectString(value.id, 'community.id'),
    memberNodeIds,
  };
  if (typeof value.label === 'string') {
    return { ...base, label: value.label };
  }
  return base;
}

function parseNodeVisual(value: unknown): GraphViewNodeVisual {
  if (!isRecord(value)) {
    throw new TypeError('Graph view JSON node visual must be an object.');
  }
  const base = {
    fill: expectString(value.fill, 'visual.fill'),
    size: expectNumber(value.size, 'visual.size'),
  };
  if (typeof value.label === 'string') {
    return { ...base, label: value.label };
  }
  return base;
}

function parseStrokeStyle(value: unknown): GraphViewStrokeStyle {
  if (value === 'dashed') {
    return 'dashed';
  }
  return 'solid';
}

function parseEdgeVisual(value: unknown): GraphViewEdgeVisual {
  if (!isRecord(value)) {
    throw new TypeError('Graph view JSON edge visual must be an object.');
  }
  const base = {
    stroke: expectString(value.stroke, 'visual.stroke'),
    strokeStyle: parseStrokeStyle(value.strokeStyle),
    thickness: expectNumber(value.thickness, 'visual.thickness'),
  };
  if (typeof value.label === 'string') {
    return { ...base, label: value.label };
  }
  return base;
}

function parseVisualMap<T>(
  value: unknown,
  parseItem: (item: unknown) => T,
): { readonly [id: string]: T } {
  const source = isRecord(value) ? value : {};
  const mapped: { [id: string]: T } = {};
  for (const [id, item] of Object.entries(source)) {
    mapped[id] = parseItem(item);
  }
  return mapped;
}

function parseStylePatch(value: unknown): Partial<GraphViewStyle> {
  if (!isRecord(value)) {
    return {};
  }
  const patch: {
    -readonly [K in keyof GraphViewStyle]?: GraphViewStyle[K];
  } = {};
  if (value.theme === 'light' || value.theme === 'dark') {
    patch.theme = value.theme;
  }
  if (value.colorBy === 'community' || value.colorBy === 'type') {
    patch.colorBy = value.colorBy;
  }
  if (typeof value.sizeMetric === 'string') {
    patch.sizeMetric = value.sizeMetric;
  }
  if (
    value.sizeScale === 'linear' ||
    value.sizeScale === 'log' ||
    value.sizeScale === 'quantile'
  ) {
    patch.sizeScale = value.sizeScale;
  }
  if (typeof value.minNodeSize === 'number') {
    patch.minNodeSize = value.minNodeSize;
  }
  if (typeof value.maxNodeSize === 'number') {
    patch.maxNodeSize = value.maxNodeSize;
  }
  if (typeof value.thicknessByWeight === 'boolean') {
    patch.thicknessByWeight = value.thicknessByWeight;
  }
  if (typeof value.minThickness === 'number') {
    patch.minThickness = value.minThickness;
  }
  if (typeof value.maxThickness === 'number') {
    patch.maxThickness = value.maxThickness;
  }
  if (typeof value.dashedUndirected === 'boolean') {
    patch.dashedUndirected = value.dashedUndirected;
  }
  if (typeof value.showNodeLabels === 'boolean') {
    patch.showNodeLabels = value.showNodeLabels;
  }
  if (typeof value.showEdgeLabels === 'boolean') {
    patch.showEdgeLabels = value.showEdgeLabels;
  }
  return patch;
}

export function deserializeGraphView(json: string): GraphView {
  const parsed: unknown = JSON.parse(json);
  if (!isRecord(parsed)) {
    throw new TypeError('Graph view JSON must be an object.');
  }
  if (!isRecord(parsed.elements) || !isRecord(parsed.positions)) {
    throw new TypeError('Graph view JSON is missing layers.');
  }
  const elements = {
    nodes: expectArray(parsed.elements.nodes, 'elements.nodes').map(parseNode),
    edges: expectArray(parsed.elements.edges, 'elements.edges').map(parseEdge),
    communities: expectArray(
      parsed.elements.communities,
      'elements.communities',
    ).map(parseCommunity),
  };
  const positionNodes = isRecord(parsed.positions.nodes)
    ? parsed.positions.nodes
    : {};
  const nodes: { [id: string]: GraphViewPosition } = {};
  for (const [id, position] of Object.entries(positionNodes)) {
    if (!isRecord(position)) {
      continue;
    }
    const x = expectNumber(position.x, `positions.${id}.x`);
    const y = expectNumber(position.y, `positions.${id}.y`);
    if (typeof position.z === 'number' && Number.isFinite(position.z)) {
      nodes[id] = { x, y, z: position.z };
    } else {
      nodes[id] = { x, y };
    }
  }
  if (!isRecord(parsed.visuals)) {
    throw new TypeError('Graph view JSON is missing visuals.');
  }
  return {
    elements,
    positions: { nodes },
    visuals: {
      nodes: parseVisualMap(parsed.visuals.nodes, parseNodeVisual),
      edges: parseVisualMap(parsed.visuals.edges, parseEdgeVisual),
    },
    style: resolveStyle(parseStylePatch(parsed.style)),
  };
}
