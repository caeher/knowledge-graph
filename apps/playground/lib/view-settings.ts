import type {
  GraphEdge,
  ProvenanceOrigin,
} from '@caeher/knowledge-graph-graph-model';
import {
  createGraphView,
  type GraphView,
  type GraphViewTheme,
} from '@caeher/knowledge-graph-graph-view';
import type { InteractionProjection } from '@caeher/knowledge-graph-interaction-controller';

export const RENDERERS = {
  cytoscape: 'Cytoscape',
  sigma: 'Sigma (WebGL)',
  d3: 'D3 (SVG)',
  three: 'Three.js (3D)',
} as const;

export const LAYOUTS = {
  'force-atlas2': 'ForceAtlas2',
  'd3-force': 'D3 Force',
  'fruchterman-reingold': 'Fruchterman-Reingold',
  hierarchical: 'Jerárquico',
  radial: 'Radial',
  circular: 'Circular',
} as const;

export type RendererId = keyof typeof RENDERERS;
export type LayoutId = keyof typeof LAYOUTS;

export interface ViewSettings {
  readonly renderer: RendererId;
  readonly layout: LayoutId;
  readonly theme: GraphViewTheme;
  readonly spacing: number;
  readonly nodeSize: number;
  readonly colorBy: 'community' | 'type';
  readonly showNodeLabels: boolean;
  readonly showEdgeLabels: boolean;
}

export const DEFAULT_SETTINGS: ViewSettings = {
  renderer: 'cytoscape',
  layout: 'force-atlas2',
  theme: 'light',
  spacing: 50,
  nodeSize: 14,
  colorBy: 'community',
  showNodeLabels: true,
  showEdgeLabels: false,
};

/** Alguien la escribió: un enlace, la estructura del documento o una edición manual. */
export const EXPLICIT_ORIGINS: readonly ProvenanceOrigin[] = [
  'explicit',
  'structural',
  'manual',
];
/** La dedujo un proceso: puede no ser cierta. */
export const INFERRED_ORIGINS: readonly ProvenanceOrigin[] = [
  'extracted',
  'inferred',
  'semantic',
];

export const isInferred = ({ provenance }: GraphEdge): boolean =>
  provenance.length > 0 &&
  provenance.every(({ origin }) => INFERRED_ORIGINS.includes(origin));

const INFERRED_STROKE: Record<GraphViewTheme, string> = {
  light: '#a3acba',
  dark: '#5d6879',
};

/** Lo inferido se distingue por el trazo y por «≈» en la etiqueta, no solo por el color. */
export function createPlaygroundView(
  { snapshot, positions }: InteractionProjection,
  settings: ViewSettings,
): GraphView {
  const view = createGraphView({
    snapshot,
    positions,
    style: {
      theme: settings.theme,
      colorBy: settings.colorBy,
      sizeMetric: 'pagerank',
      minNodeSize: settings.nodeSize * 0.5,
      maxNodeSize: settings.nodeSize * 1.6,
      minThickness: 1,
      maxThickness: 3,
      // El trazo discontinuo queda reservado para lo inferido.
      dashedUndirected: false,
      showNodeLabels: settings.showNodeLabels,
      showEdgeLabels: settings.showEdgeLabels,
    },
  });
  const edges = { ...view.visuals.edges };
  for (const edge of snapshot.edges) {
    const visual = edges[edge.id];
    if (visual !== undefined && isInferred(edge)) {
      edges[edge.id] = {
        ...visual,
        stroke: INFERRED_STROKE[settings.theme],
        strokeStyle: 'dashed',
        thickness: 1,
        ...(visual.label === undefined ? {} : { label: `≈ ${visual.label}` }),
      };
    }
  }
  return { ...view, visuals: { ...view.visuals, edges } };
}
