import type { AnalyticsAlgorithmOptions } from '@knowledge-graph/contracts';

import type { PathCost } from './path-cost.js';

export interface StructuralMetrics {
  readonly nodeCount: number;
  readonly edgeCount: number;
  readonly density: number;
  readonly clustering: Readonly<Record<string, number>>;
  readonly averageClustering: number;
  readonly weaklyConnectedComponents: readonly (readonly string[])[];
  readonly stronglyConnectedComponents: readonly (readonly string[])[];
}

export interface WeightedPath {
  readonly nodeIds: readonly string[];
  readonly cost: number;
}

export interface WeightedPathRequest extends AnalyticsAlgorithmOptions {
  readonly source: string;
  readonly target: string;
  readonly k?: number | undefined;
  readonly cost?: PathCost | undefined;
}

export type LinkPredictionMethod =
  | 'common-neighbors'
  | 'jaccard'
  | 'adamic-adar'
  | 'resource-allocation';

export interface LinkSuggestion {
  readonly source: string;
  readonly target: string;
  readonly score: number;
  readonly method: LinkPredictionMethod;
}

export interface LinkPredictionRequest extends AnalyticsAlgorithmOptions {
  readonly method?: LinkPredictionMethod | undefined;
  readonly methods?: readonly LinkPredictionMethod[] | undefined;
  readonly hops?: number | undefined;
  readonly limit?: number | undefined;
}

export interface NeighborhoodAnalysis {
  readonly nodeId: string;
  readonly hops: number;
  readonly neighbors: readonly string[];
  readonly degree: number;
  readonly clustering: number;
  readonly reachedNodeIds: readonly string[];
}

export interface NeighborhoodRequest extends AnalyticsAlgorithmOptions {
  readonly nodeId: string;
  readonly hops?: number | undefined;
}
