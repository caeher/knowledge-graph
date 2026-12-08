import type { JsonObject } from '@caeher/knowledge-graph-graph-model';

/** Algoritmos de centralidad soportados por el provider integrado. */
export type AnalyticsAlgorithm =
  | 'degree'
  | 'pagerank'
  | 'betweenness'
  | 'betweenness-sampling'
  | 'closeness'
  | 'eigenvector';

export interface AnalyticsGraphNode {
  readonly id: string;
}

export interface AnalyticsGraphEdge {
  readonly id?: string | undefined;
  readonly source: string;
  readonly target: string;
  readonly type?: string | undefined;
  readonly directed?: boolean | undefined;
  readonly weight?: number | undefined;
}

export interface AnalyticsAlgorithmOptions {
  readonly relationshipTypes?: readonly string[] | undefined;
  readonly directed?: boolean | undefined;
  readonly useWeight?: boolean | undefined;
  readonly damping?: number | undefined;
  readonly maxIterations?: number | undefined;
  readonly tolerance?: number | undefined;
  /** Tamaño de muestra para `betweenness-sampling`. */
  readonly sampleSize?: number | undefined;
  readonly seed?: number | undefined;
}

export interface AnalyticsMetricRequest {
  readonly algorithm: AnalyticsAlgorithm;
  readonly options?: AnalyticsAlgorithmOptions | undefined;
}

export interface AnalyticsRunInput {
  readonly nodes: readonly AnalyticsGraphNode[];
  readonly edges: readonly AnalyticsGraphEdge[];
  readonly metrics: readonly AnalyticsMetricRequest[];
  /** Huella opcional del grafo; si falta, la calcula el provider. */
  readonly graphFingerprint?: string | undefined;
}

export interface AnalyticsRunOptions {
  readonly algorithmVersion?: string | undefined;
}

/** Métrica almacenada como anotación, separada de `properties`. */
export interface AnalyticsNodeAnnotation {
  readonly nodeId: string;
  readonly metric: AnalyticsAlgorithm;
  readonly value: number;
  readonly algorithmVersion: string;
  readonly parameters: JsonObject;
  readonly graphFingerprint: string;
  readonly converged?: boolean | undefined;
}

export interface AnalyticsEdgeAnnotation {
  readonly edgeId: string;
  readonly metric: AnalyticsAlgorithm;
  readonly value: number;
  readonly algorithmVersion: string;
  readonly parameters: JsonObject;
  readonly graphFingerprint: string;
  readonly converged?: boolean | undefined;
}

export interface AnalyticsGlobalAnnotation {
  readonly metric: AnalyticsAlgorithm;
  readonly value: number;
  readonly algorithmVersion: string;
  readonly parameters: JsonObject;
  readonly graphFingerprint: string;
  readonly converged?: boolean | undefined;
}

export interface AnalyticsRunResult {
  readonly graphFingerprint: string;
  readonly nodeAnnotations: readonly AnalyticsNodeAnnotation[];
  readonly edgeAnnotations: readonly AnalyticsEdgeAnnotation[];
  readonly globalAnnotations: readonly AnalyticsGlobalAnnotation[];
}

export function isAnalyticsAlgorithm(
  value: string,
): value is AnalyticsAlgorithm {
  return (
    value === 'degree' ||
    value === 'pagerank' ||
    value === 'betweenness' ||
    value === 'betweenness-sampling' ||
    value === 'closeness' ||
    value === 'eigenvector'
  );
}
