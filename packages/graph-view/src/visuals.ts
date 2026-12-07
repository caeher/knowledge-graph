import {
  communityColor,
  defaultEdgeStroke,
  typeColor,
  unassignedFill,
} from './palettes.js';
import { scaleById } from './scales.js';
import type {
  GraphViewEdge,
  GraphViewEdgeVisual,
  GraphViewElements,
  GraphViewNode,
  GraphViewNodeVisual,
  GraphViewStyle,
  GraphViewVisuals,
} from './types.js';

function metricValue(node: GraphViewNode, metric: string): number {
  if (metric === 'weight') {
    return node.weight;
  }
  const fromMetrics = node.metrics[metric];
  return fromMetrics ?? 0;
}

function nodeFill(node: GraphViewNode, style: GraphViewStyle): string {
  switch (style.colorBy) {
    case 'community': {
      if (node.communityId === undefined) {
        return unassignedFill(style.theme);
      }
      return communityColor(node.communityId, style.theme);
    }
    case 'type':
      return typeColor(node.type, style.theme);
    default: {
      const _exhaustive: never = style.colorBy;
      throw new Error(`Unhandled colorBy: ${String(_exhaustive)}`);
    }
  }
}

function nodeVisual(
  node: GraphViewNode,
  style: GraphViewStyle,
  sizes: { readonly [id: string]: number },
): GraphViewNodeVisual {
  const size = sizes[node.id] ?? style.minNodeSize;
  const fill = nodeFill(node, style);
  if (style.showNodeLabels) {
    return { fill, size, label: node.label };
  }
  return { fill, size };
}

function edgeVisual(
  edge: GraphViewEdge,
  style: GraphViewStyle,
  thicknesses: { readonly [id: string]: number },
): GraphViewEdgeVisual {
  const stroke = defaultEdgeStroke(style.theme);
  const strokeStyle =
    style.dashedUndirected && !edge.directed ? 'dashed' : 'solid';
  const thickness = style.thicknessByWeight
    ? (thicknesses[edge.id] ?? style.minThickness)
    : style.minThickness;
  if (style.showEdgeLabels) {
    return { stroke, strokeStyle, thickness, label: edge.type };
  }
  return { stroke, strokeStyle, thickness };
}

export function computeVisuals(
  elements: GraphViewElements,
  style: GraphViewStyle,
): GraphViewVisuals {
  const sizeEntries = elements.nodes.map(
    (node) => [node.id, metricValue(node, style.sizeMetric)] as const,
  );
  const sizes = scaleById(
    sizeEntries,
    style.sizeScale,
    style.minNodeSize,
    style.maxNodeSize,
  );

  const thicknessEntries = elements.edges.map(
    (edge) => [edge.id, edge.weight] as const,
  );
  const thicknesses = scaleById(
    thicknessEntries,
    'linear',
    style.minThickness,
    style.maxThickness,
  );

  const nodes: { [id: string]: GraphViewNodeVisual } = {};
  for (const node of elements.nodes) {
    nodes[node.id] = nodeVisual(node, style, sizes);
  }

  const edges: { [id: string]: GraphViewEdgeVisual } = {};
  for (const edge of elements.edges) {
    edges[edge.id] = edgeVisual(edge, style, thicknesses);
  }

  return { nodes, edges };
}
