import type { JsonObject } from '@caeher/knowledge-graph-graph-model';

/** Algoritmos de detección de comunidades del provider integrado. */
export type CommunityDetectionAlgorithm =
  | 'louvain'
  | 'leiden'
  | 'label-propagation'
  | 'connected-components'
  | 'girvan-newman';

/** Función de calidad para Leiden (y resolución de Louvain). */
export type CommunityQualityFunction = 'modularity' | 'cpm';

/** Origen del nombre de una comunidad. */
export type CommunityNamingMethod = 'keywords' | 'llm';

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
  /** Parámetro de resolución para Louvain y Leiden (γ). */
  readonly resolution?: number | undefined;
  readonly seed?: number | undefined;
  readonly directed?: boolean | undefined;
  readonly useWeight?: boolean | undefined;
  readonly relationshipTypes?: readonly string[] | undefined;
  readonly maxIterations?: number | undefined;
  /** `weak` (predeterminado) o `strong` para `connected-components` en grafos dirigidos. */
  readonly componentMode?: 'weak' | 'strong' | undefined;
  /** Calidad de Leiden: modularidad (predeterminado) o CPM. */
  readonly qualityFunction?: CommunityQualityFunction | undefined;
  /**
   * Corte explícito para Girvan-Newman (número máximo de comunidades).
   * Obligatorio cuando `algorithm` es `girvan-newman`.
   */
  readonly maxCommunities?: number | undefined;
  /** Tamaño máximo del grafo para Girvan-Newman, por su coste (500 por defecto). */
  readonly maxNodes?: number | undefined;
  /** `keywords` (predeterminado) o `llm` si hay un provider registrado. */
  readonly naming?: CommunityNamingMethod | undefined;
}

export interface DetectedCommunity {
  readonly id: string;
  readonly memberNodeIds: readonly string[];
  readonly parentId?: string | undefined;
  readonly level?: number | undefined;
  readonly label?: string | undefined;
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
    value === 'leiden' ||
    value === 'label-propagation' ||
    value === 'connected-components' ||
    value === 'girvan-newman'
  );
}

export function isCommunityQualityFunction(
  value: string,
): value is CommunityQualityFunction {
  return value === 'modularity' || value === 'cpm';
}

export function isCommunityNamingMethod(
  value: string,
): value is CommunityNamingMethod {
  return value === 'keywords' || value === 'llm';
}
