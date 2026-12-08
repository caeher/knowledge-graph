import type {
  GraphLayout as AnyGraphLayout,
  LayoutBounds,
  LayoutCapability,
  LayoutGraphEdge,
  LayoutGraphNode,
  LayoutInput,
  LayoutPosition,
  LayoutProgress,
} from '@caeher/knowledge-graph-contracts';
import type { JsonObject } from '@caeher/knowledge-graph-graph-model';

export type {
  LayoutBounds,
  LayoutCapability,
  LayoutGraphEdge,
  LayoutGraphNode,
  LayoutPosition,
};

export type LayoutAlgorithm = 'circular' | 'radial' | 'hierarchical' | 'grid';

export type LayoutDirection = 'tb' | 'lr';

export type LayoutPhase = 'structure' | 'placed';

export interface GraphLayout extends AnyGraphLayout {
  readonly algorithm: LayoutAlgorithm;
}

export interface LayoutComputeOptions {
  readonly radius?: number;
  readonly spacing?: number;
  readonly rootNodeId?: string;
  readonly direction?: LayoutDirection;
  readonly layerGap?: number;
  readonly nodeGap?: number;
  readonly incremental?: boolean;
  readonly z?: number;
}

export interface LayoutComputeInput extends LayoutInput<LayoutComputeOptions> {
  readonly algorithm: LayoutAlgorithm;
}

export interface LayoutStepState extends LayoutProgress {
  readonly phase: LayoutPhase;
  readonly layout: GraphLayout;
  readonly structure?: JsonObject;
}

export const LAYOUT_CAPABILITIES: readonly LayoutCapability[] = [
  '2d',
  '3d',
  'fixed-nodes',
  'incremental',
];
