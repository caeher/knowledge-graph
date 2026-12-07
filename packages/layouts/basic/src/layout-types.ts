import type { LayoutCapability } from '@knowledge-graph/contracts';
import type { JsonObject } from '@knowledge-graph/graph-model';

export type { LayoutCapability };

export type LayoutAlgorithm = 'circular' | 'radial' | 'hierarchical' | 'grid';

export type LayoutDirection = 'tb' | 'lr';

export type LayoutPhase = 'structure' | 'placed';

export interface LayoutPosition {
  readonly x: number;
  readonly y: number;
  readonly z?: number;
}

export interface LayoutBounds {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly minZ?: number;
  readonly maxZ?: number;
}

export interface GraphLayout {
  readonly algorithm: LayoutAlgorithm;
  readonly positions: { readonly [nodeId: string]: LayoutPosition };
  readonly bounds: LayoutBounds;
  readonly parameters: JsonObject;
}

export interface LayoutGraphNode {
  readonly id: string;
}

export interface LayoutGraphEdge {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly directed: boolean;
  readonly weight: number;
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

export interface LayoutComputeInput {
  readonly nodes: readonly LayoutGraphNode[];
  readonly edges: readonly LayoutGraphEdge[];
  readonly algorithm: LayoutAlgorithm;
  readonly options?: LayoutComputeOptions;
  readonly previous?: GraphLayout;
  readonly fixedPositions?: { readonly [nodeId: string]: LayoutPosition };
}

export interface LayoutStepState {
  readonly iteration: number;
  readonly done: boolean;
  readonly cancelled: boolean;
  readonly phase: LayoutPhase;
  /** Tiempo de cálculo acumulado entre pasos. */
  readonly elapsedMs: number;
  readonly layout: GraphLayout;
  readonly structure?: JsonObject;
}

export const LAYOUT_CAPABILITIES: readonly LayoutCapability[] = [
  '2d',
  '3d',
  'fixed-nodes',
  'incremental',
];
