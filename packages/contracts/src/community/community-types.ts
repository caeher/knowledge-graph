import type { JsonObject } from '@knowledge-graph/graph-model';

/** Algoritmos de detección de comunidades del provider integrado. */
export type CommunityDetectionAlgorithm =
  'louvain' | 'label-propagation' | 'connected-components';

export interface CommunityGraphNode {
  readonly id: string;
}

export interface CommunityGraphEdge {
  readonly id?: string | undefined;
  readonly source: string;
  readonly target: string;
  readonly type?: string | undefined;
  readonly directed?: boolean | undefined;
  readonly weight?: number | undefined;
}

export interface CommunityDetectionOptions {
  readonly algorithm?: CommunityDetectionAlgorithm | undefined;
  /** Parámetro de resolución para Louvain (γ). */
  readonly resolution?: number | undefined;
  readonly seed?: number | undefined;
  readonly directed?: boolean | undefined;
  readonly useWeight?: boolean | undefined;
  readonly relationshipTypes?: readonly string[] | undefined;
  readonly maxIterations?: number | undefined;
  /** `weak` (predeterminado) o `strong` para `connected-components` en grafos dirigidos. */
  readonly componentMode?: 'weak' | 'strong' | undefined;
}

export interface DetectedCommunity {
  readonly id: string;
  readonly memberNodeIds: readonly string[];
  readonly parentId?: string | undefined;
  readonly level?: number | undefined;
  readonly metrics?: JsonObject | undefined;
}

export interface CommunityDetectionResult {
  readonly algorithm: CommunityDetectionAlgorithm;
  readonly parameters: JsonObject;
  readonly graphFingerprint: string;
  readonly modularity?: number | undefined;
  readonly communities: readonly DetectedCommunity[];
}

export interface CommunityDetectInput {
  readonly nodes: readonly CommunityGraphNode[];
  readonly edges: readonly CommunityGraphEdge[];
  readonly options?: CommunityDetectionOptions | undefined;
  readonly graphFingerprint?: string | undefined;
}

export function isCommunityDetectionAlgorithm(
  value: string,
): value is CommunityDetectionAlgorithm {
  return (
    value === 'louvain' ||
    value === 'label-propagation' ||
    value === 'connected-components'
  );
}
