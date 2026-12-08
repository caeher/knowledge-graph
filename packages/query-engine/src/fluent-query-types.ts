import type {
  AnalyticsAlgorithm,
  GraphStorageFilter,
} from '@caeher/knowledge-graph-contracts';
import type {
  GraphEdge,
  GraphNode,
  JsonValue,
} from '@caeher/knowledge-graph-graph-model';

import type { GraphFluentEvidenceFilter } from './fluent-evidence.js';
import type { GraphFluentMetricFilter } from './fluent-metrics.js';

import type {
  GraphFluentSemanticSearch,
  SemanticFilterPlan,
  SemanticSearchHit,
} from './semantic-search.js';
import type {
  GraphFluentTextSearch,
  TextSearchHit,
} from './text-search-types.js';

/** Selector inicial de nodos en la API fluida. */
export interface GraphFluentNodesSelector {
  readonly ids?: readonly string[] | undefined;
  readonly type?: string | undefined;
  readonly types?: readonly string[] | undefined;
}

export type GraphFluentComparisonOperator =
  'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'in';

export type GraphFluentWhereRecordValue =
  | string
  | number
  | boolean
  | null
  | readonly (string | number | boolean | null)[]
  | Partial<
      Record<GraphFluentComparisonOperator, number | string | boolean | null>
    >
  | Partial<
      Record<
        GraphFluentComparisonOperator,
        readonly (string | number | boolean | null)[]
      >
    >;

export type GraphFluentWhereRecord = {
  readonly [field: string]: GraphFluentWhereRecordValue;
};

export type GraphFluentWherePredicate =
  | GraphStorageFilter
  | GraphFluentWhereRecord
  | { readonly and: readonly GraphFluentWherePredicate[] }
  | { readonly or: readonly GraphFluentWherePredicate[] }
  | { readonly not: GraphFluentWherePredicate };

export interface GraphFluentNeighborsOptions {
  readonly depth?: number | undefined;
  readonly direction?: 'out' | 'in' | 'both' | undefined;
}

export type GraphFluentOrderField =
  | 'id'
  | 'label'
  | 'type'
  | 'weight'
  | 'createdAt'
  | 'updatedAt'
  | { readonly property: string }
  | { readonly metric: AnalyticsAlgorithm };

export interface GraphFluentPathOptions {
  readonly from: string;
  readonly to: string;
  readonly maxLength?: number | undefined;
  readonly relationshipTypes?: readonly string[] | undefined;
  readonly direction?: 'out' | 'in' | 'both' | undefined;
}

export type GraphFluentProjectField =
  | 'id'
  | 'label'
  | 'type'
  | 'content'
  | 'weight'
  | 'properties'
  | 'metadata'
  | 'provenance';

export interface GraphFluentAggregate {
  readonly count?: boolean | undefined;
  readonly by?: 'type' | 'label' | undefined;
}

export interface GraphFluentOrderBy {
  readonly field: GraphFluentOrderField;
  readonly direction?: 'asc' | 'desc' | undefined;
}

/**
 * Representación intermedia serializable de una consulta fluida; los backends pueden
 * traducirla o el planificador la ejecuta por fases.
 */
export interface GraphFluentQueryDefinition {
  readonly nodes?: GraphFluentNodesSelector | undefined;
  readonly where?: readonly GraphFluentWherePredicate[] | undefined;
  readonly neighbors?: GraphFluentNeighborsOptions | undefined;
  readonly relationshipTypes?: readonly string[] | undefined;
  readonly minConfidence?: number | undefined;
  readonly minWeight?: number | undefined;
  readonly orderBy?: readonly GraphFluentOrderBy[] | undefined;
  readonly limit?: number | undefined;
  readonly after?: string | undefined;
  readonly search?: GraphFluentTextSearch | undefined;
  readonly semantic?: GraphFluentSemanticSearch | undefined;
  readonly path?: GraphFluentPathOptions | undefined;
  readonly communityId?: string | undefined;
  readonly evidence?: GraphFluentEvidenceFilter | undefined;
  readonly metricFilter?: GraphFluentMetricFilter | undefined;
  readonly project?: readonly GraphFluentProjectField[] | undefined;
  readonly aggregate?: GraphFluentAggregate | undefined;
}

export type GraphFluentExecutionTarget = 'storage' | 'memory';

export interface GraphFluentPlanStep {
  readonly id: string;
  readonly description: string;
  readonly target: GraphFluentExecutionTarget;
}

export interface GraphFluentQueryPlan {
  readonly definition: GraphFluentQueryDefinition;
  readonly steps: readonly GraphFluentPlanStep[];
}

export interface GraphFluentQueryResult {
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
  readonly nextCursor?: string | undefined;
  readonly search?:
    | {
        readonly matches: readonly TextSearchHit[];
      }
    | undefined;
  readonly semantic?:
    | {
        readonly matches: readonly SemanticSearchHit[];
        readonly partial: boolean;
        readonly plan: SemanticFilterPlan;
      }
    | undefined;
  readonly projection?:
    readonly Readonly<Record<string, JsonValue>>[] | undefined;
  readonly aggregates?:
    | {
        readonly count?: number | undefined;
        readonly by?: Readonly<Record<string, number>> | undefined;
      }
    | undefined;
}

export interface GraphFluentQueryExplain {
  readonly plan: GraphFluentQueryPlan;
  readonly semantic?: SemanticFilterPlan | undefined;
}
