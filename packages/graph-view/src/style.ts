import { DEFAULT_GRAPH_VIEW_STYLE, type GraphViewStyle } from './types.js';

export function mergeStyle(
  base: GraphViewStyle,
  patch: Partial<GraphViewStyle> | undefined,
): GraphViewStyle {
  if (patch === undefined) {
    return base;
  }
  return {
    theme: patch.theme ?? base.theme,
    colorBy: patch.colorBy ?? base.colorBy,
    sizeMetric: patch.sizeMetric ?? base.sizeMetric,
    sizeScale: patch.sizeScale ?? base.sizeScale,
    minNodeSize: patch.minNodeSize ?? base.minNodeSize,
    maxNodeSize: patch.maxNodeSize ?? base.maxNodeSize,
    thicknessByWeight: patch.thicknessByWeight ?? base.thicknessByWeight,
    minThickness: patch.minThickness ?? base.minThickness,
    maxThickness: patch.maxThickness ?? base.maxThickness,
    dashedUndirected: patch.dashedUndirected ?? base.dashedUndirected,
    showNodeLabels: patch.showNodeLabels ?? base.showNodeLabels,
    showEdgeLabels: patch.showEdgeLabels ?? base.showEdgeLabels,
  };
}

export function resolveStyle(
  patch: Partial<GraphViewStyle> | undefined,
): GraphViewStyle {
  return mergeStyle(DEFAULT_GRAPH_VIEW_STYLE, patch);
}
