import type { JsonObject } from '@caeher/knowledge-graph-graph-model';

export type GraphViewTheme = 'light' | 'dark';
export type GraphViewColorBy = 'community' | 'type';
export type GraphViewSizeScale = 'linear' | 'log' | 'quantile';
export type GraphViewStrokeStyle = 'solid' | 'dashed';

export interface GraphViewStyle {
  readonly theme: GraphViewTheme;
  readonly colorBy: GraphViewColorBy;
  readonly sizeMetric: string;
  readonly sizeScale: GraphViewSizeScale;
  readonly minNodeSize: number;
  readonly maxNodeSize: number;
  readonly thicknessByWeight: boolean;
  readonly minThickness: number;
  readonly maxThickness: number;
  readonly dashedUndirected: boolean;
  readonly showNodeLabels: boolean;
  readonly showEdgeLabels: boolean;
}

export const DEFAULT_GRAPH_VIEW_STYLE: GraphViewStyle = {
  theme: 'light',
  colorBy: 'community',
  sizeMetric: 'weight',
  sizeScale: 'linear',
  minNodeSize: 8,
  maxNodeSize: 32,
  thicknessByWeight: true,
  minThickness: 1,
  maxThickness: 6,
  dashedUndirected: true,
  showNodeLabels: true,
  showEdgeLabels: false,
};

export interface GraphViewNode {
  readonly id: string;
  readonly type: string;
  readonly label: string;
  readonly communityId?: string;
  readonly weight: number;
  readonly metrics: Readonly<Record<string, number>>;
}

export interface GraphViewEdge {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly type: string;
  readonly weight: number;
  readonly directed: boolean;
}

export interface GraphViewCommunity {
  readonly id: string;
  readonly memberNodeIds: readonly string[];
  readonly label?: string;
}

export interface GraphViewElements {
  readonly nodes: readonly GraphViewNode[];
  readonly edges: readonly GraphViewEdge[];
  readonly communities: readonly GraphViewCommunity[];
}

export interface GraphViewPosition {
  readonly x: number;
  readonly y: number;
  readonly z?: number;
}

export interface GraphViewPositions {
  readonly nodes: { readonly [nodeId: string]: GraphViewPosition };
}

export interface GraphViewNodeVisual {
  readonly fill: string;
  readonly size: number;
  readonly label?: string;
}

export interface GraphViewEdgeVisual {
  readonly stroke: string;
  readonly strokeStyle: GraphViewStrokeStyle;
  readonly thickness: number;
  readonly label?: string;
}

export interface GraphViewVisuals {
  readonly nodes: { readonly [nodeId: string]: GraphViewNodeVisual };
  readonly edges: { readonly [edgeId: string]: GraphViewEdgeVisual };
}

/**
 * Vista headless de tres capas. `elements`, `positions` y `visuals` se
 * actualizan por separado; el grafo semántico no vive aquí.
 */
export interface GraphView {
  readonly elements: GraphViewElements;
  readonly positions: GraphViewPositions;
  readonly visuals: GraphViewVisuals;
  readonly style: GraphViewStyle;
}

export interface GraphViewDiff {
  readonly nodesAdded: readonly string[];
  readonly nodesRemoved: readonly string[];
  /** Mismo id con otros datos: etiqueta, tipo, comunidad o métricas. */
  readonly nodesUpdated: readonly string[];
  readonly nodesMoved: readonly string[];
  readonly nodesRestyled: readonly string[];
  readonly edgesAdded: readonly string[];
  readonly edgesRemoved: readonly string[];
  /** Mismo id con otros extremos, tipo, dirección o peso. */
  readonly edgesUpdated: readonly string[];
  readonly edgesRestyled: readonly string[];
  readonly communitiesAdded: readonly string[];
  readonly communitiesRemoved: readonly string[];
  readonly communitiesUpdated: readonly string[];
}

export type GraphViewJson = JsonObject;
