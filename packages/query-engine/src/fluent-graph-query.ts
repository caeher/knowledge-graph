import { GRAPH_MODEL_SCHEMA_VERSION } from '@caeher/knowledge-graph-graph-model';
import type {
  GraphNode,
  GraphSnapshot,
} from '@caeher/knowledge-graph-graph-model';

import {
  acceptsEdge,
  countFluentQueryDefinition,
  executeFluentQueryDefinition,
  expandsNeighbors,
  nonEmpty,
  streamFluentQueryDefinition,
} from './fluent-query-execute.js';
import { planFluentQuery } from './fluent-query-plan.js';
import {
  evidenceOptionsToFilter,
  type GraphFluentEvidenceOptions,
} from './fluent-evidence.js';
import { extractSubgraphFromSource } from './subgraph.js';
import type { GraphFluentMetricFilter } from './fluent-metrics.js';
import type {
  GraphFluentAggregate,
  GraphFluentNeighborsOptions,
  GraphFluentNodesSelector,
  GraphFluentOrderBy,
  GraphFluentPathOptions,
  GraphFluentProjectField,
  GraphFluentQueryDefinition,
  GraphFluentQueryExplain,
  GraphFluentQueryResult,
  GraphFluentWherePredicate,
} from './fluent-query-types.js';
import type { GraphQuerySource } from './graph-query-source.js';
import type { GraphQueryEngineContext } from './query-engine-context.js';
import {
  explainSemanticSearch,
  type SemanticSearchOptions,
} from './semantic-search.js';
import type {
  GraphFluentTextSearch,
  TextSearchQueryOptions,
} from './text-search-types.js';

function cloneDefinition(
  definition: GraphFluentQueryDefinition,
): GraphFluentQueryDefinition {
  return structuredClone(definition);
}

export interface FluentGraphQuery {
  readonly definition: GraphFluentQueryDefinition;
  nodes(selector: GraphFluentNodesSelector): FluentGraphQuery;
  where(predicate: GraphFluentWherePredicate): FluentGraphQuery;
  neighbors(options?: GraphFluentNeighborsOptions): FluentGraphQuery;
  relationships(types: readonly string[]): FluentGraphQuery;
  minConfidence(minimum: number): FluentGraphQuery;
  minWeight(minimum: number): FluentGraphQuery;
  orderBy(...orders: readonly GraphFluentOrderBy[]): FluentGraphQuery;
  limit(value: number): FluentGraphQuery;
  after(cursor: string): FluentGraphQuery;
  search(text: string, options?: TextSearchQueryOptions): FluentGraphQuery;
  semantic(
    query: string | readonly number[],
    options?: SemanticSearchOptions,
  ): FluentGraphQuery;
  path(options: GraphFluentPathOptions): FluentGraphQuery;
  community(id: string): FluentGraphQuery;
  evidence(options: GraphFluentEvidenceOptions): FluentGraphQuery;
  verified(): FluentGraphQuery;
  metric(filter: GraphFluentMetricFilter): FluentGraphQuery;
  project(fields: readonly GraphFluentProjectField[]): FluentGraphQuery;
  aggregate(spec: GraphFluentAggregate): FluentGraphQuery;
  asSubgraph(): Promise<GraphSnapshot>;
  explain(): GraphFluentQueryExplain;
  execute(): Promise<GraphFluentQueryResult>;
  stream(): AsyncGenerator<GraphNode>;
  count(): Promise<number>;
  first(): Promise<GraphNode | undefined>;
}

function appendWhere(
  definition: GraphFluentQueryDefinition,
  predicate: GraphFluentWherePredicate,
): GraphFluentQueryDefinition {
  const where = definition.where ?? [];
  return { ...definition, where: [...where, predicate] };
}

export function createFluentGraphQuery(
  source: GraphQuerySource,
  initial: GraphFluentQueryDefinition = {},
  context: GraphQueryEngineContext = {},
): FluentGraphQuery {
  const definition = cloneDefinition(initial);

  const query: FluentGraphQuery = {
    get definition() {
      return cloneDefinition(definition);
    },

    nodes(selector) {
      return createFluentGraphQuery(
        source,
        { ...definition, nodes: selector },
        context,
      );
    },

    where(predicate) {
      return createFluentGraphQuery(
        source,
        appendWhere(definition, predicate),
        context,
      );
    },

    neighbors(options = {}) {
      return createFluentGraphQuery(
        source,
        {
          ...definition,
          neighbors: options,
        },
        context,
      );
    },

    relationships(types) {
      return createFluentGraphQuery(
        source,
        {
          ...definition,
          relationshipTypes: [...types],
        },
        context,
      );
    },

    minConfidence(minimum) {
      return createFluentGraphQuery(
        source,
        {
          ...definition,
          minConfidence: minimum,
        },
        context,
      );
    },

    minWeight(minimum) {
      return createFluentGraphQuery(
        source,
        {
          ...definition,
          minWeight: minimum,
        },
        context,
      );
    },

    orderBy(...orders) {
      return createFluentGraphQuery(
        source,
        {
          ...definition,
          orderBy: [...orders],
        },
        context,
      );
    },

    limit(value) {
      return createFluentGraphQuery(
        source,
        { ...definition, limit: value },
        context,
      );
    },

    after(cursor) {
      return createFluentGraphQuery(
        source,
        { ...definition, after: cursor },
        context,
      );
    },

    search(text, options = {}) {
      const search: GraphFluentTextSearch = { text };
      const next: GraphFluentTextSearch = {
        ...search,
        ...(options.fields === undefined ? {} : { fields: options.fields }),
        ...(options.mode === undefined ? {} : { mode: options.mode }),
        ...(options.locale === undefined ? {} : { locale: options.locale }),
        ...(options.minScore === undefined
          ? {}
          : { minScore: options.minScore }),
      };
      return createFluentGraphQuery(
        source,
        { ...definition, search: next },
        context,
      );
    },

    semantic(query, options = {}) {
      const semantic = {
        query,
        ...(options.topK === undefined ? {} : { topK: options.topK }),
        ...(options.minScore === undefined
          ? {}
          : { minScore: options.minScore }),
        ...(options.groupBy === undefined ? {} : { groupBy: options.groupBy }),
        ...(options.filter === undefined ? {} : { filter: options.filter }),
      };
      return createFluentGraphQuery(
        source,
        { ...definition, semantic },
        context,
      );
    },

    path(options) {
      return createFluentGraphQuery(
        source,
        { ...definition, path: { ...options } },
        context,
      );
    },

    community(id) {
      return createFluentGraphQuery(
        source,
        { ...definition, communityId: id },
        context,
      );
    },

    evidence(options) {
      return createFluentGraphQuery(
        source,
        { ...definition, evidence: evidenceOptionsToFilter(options) },
        context,
      );
    },

    verified() {
      return createFluentGraphQuery(
        source,
        {
          ...definition,
          evidence: {
            ...(definition.evidence ?? {}),
            excludeInferred: true,
            verification: 'confirmed',
          },
        },
        context,
      );
    },

    metric(filter) {
      return createFluentGraphQuery(
        source,
        { ...definition, metricFilter: filter },
        context,
      );
    },

    project(fields) {
      return createFluentGraphQuery(
        source,
        { ...definition, project: [...fields] },
        context,
      );
    },

    aggregate(spec) {
      return createFluentGraphQuery(
        source,
        { ...definition, aggregate: spec },
        context,
      );
    },

    async asSubgraph() {
      const result = await executeFluentQueryDefinition(
        source,
        definition,
        context,
      );
      const nodeIds = new Set(result.nodes.map((node) => node.id));
      // Una ruta o un vecindario ya traen sus relaciones; si no, las internas.
      const edges =
        definition.path !== undefined || expandsNeighbors(definition)
          ? result.edges
          : (
              await extractSubgraphFromSource(source, {
                nodeIds: [...nodeIds],
                edgeTypes: nonEmpty(definition.relationshipTypes),
              })
            ).edges.filter((edge) => acceptsEdge(edge, definition));
      const community =
        definition.communityId === undefined
          ? undefined
          : await source.getCommunity?.(definition.communityId);
      const now = new Date().toISOString();
      return {
        metadata: {
          schemaVersion: GRAPH_MODEL_SCHEMA_VERSION,
          createdAt: now,
          updatedAt: now,
          properties: {},
        },
        nodes: result.nodes,
        edges: edges.filter(
          (edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target),
        ),
        communities:
          community === undefined
            ? []
            : [
                {
                  ...community,
                  memberNodeIds: community.memberNodeIds.filter((id) =>
                    nodeIds.has(id),
                  ),
                },
              ],
      };
    },

    explain() {
      const plan = planFluentQuery(definition);
      if (definition.semantic === undefined || context.semantic === undefined) {
        return { plan };
      }
      return {
        plan,
        semantic: explainSemanticSearch(context.semantic, definition.semantic),
      };
    },

    execute() {
      return executeFluentQueryDefinition(source, definition, context);
    },

    stream() {
      return streamFluentQueryDefinition(source, definition, context);
    },

    count() {
      return countFluentQueryDefinition(source, definition, context);
    },

    async first() {
      const result = await executeFluentQueryDefinition(
        source,
        {
          ...definition,
          limit: 1,
        },
        context,
      );
      return result.nodes[0];
    },
  };

  return query;
}
