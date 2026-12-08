import type { GraphSnapshot } from '@caeher/knowledge-graph-graph-model';

import { copyElements, type NodeMetricsMap } from './elements.js';
import { filterPositions } from './positions.js';
import { resolveStyle } from './style.js';
import type { GraphView, GraphViewPositions, GraphViewStyle } from './types.js';
import { computeVisuals } from './visuals.js';

export interface CreateGraphViewOptions {
  readonly snapshot: GraphSnapshot;
  readonly positions?: GraphViewPositions;
  readonly style?: Partial<GraphViewStyle>;
  readonly nodeMetrics?: NodeMetricsMap;
}

export function createGraphView(options: CreateGraphViewOptions): GraphView {
  const elements = copyElements(options.snapshot, options.nodeMetrics);
  const style = resolveStyle(options.style);
  const positions = filterPositions(elements, options.positions);
  return {
    elements,
    positions,
    visuals: computeVisuals(elements, style),
    style,
  };
}

export function applyStyle(
  view: GraphView,
  style: Partial<GraphViewStyle>,
): GraphView {
  const nextStyle = resolveStyle({ ...view.style, ...style });
  return {
    elements: view.elements,
    positions: view.positions,
    visuals: computeVisuals(view.elements, nextStyle),
    style: nextStyle,
  };
}

export function applyPositions(
  view: GraphView,
  positions: GraphViewPositions,
): GraphView {
  return {
    elements: view.elements,
    positions: filterPositions(view.elements, positions),
    visuals: view.visuals,
    style: view.style,
  };
}
