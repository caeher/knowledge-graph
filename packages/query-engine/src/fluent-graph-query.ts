import type { GraphNode } from '@knowledge-graph/graph-model';

import {
  countFluentQueryDefinition,
  executeFluentQueryDefinition,
  streamFluentQueryDefinition,
} from './fluent-query-execute.js';
import { planFluentQuery } from './fluent-query-plan.js';
import type {
  GraphFluentNeighborsOptions,
  GraphFluentNodesSelector,
  GraphFluentOrderBy,
  GraphFluentQueryDefinition,
  GraphFluentQueryExplain,
  GraphFluentQueryResult,
  GraphFluentWherePredicate,
} from './fluent-query-types.js';
import type { GraphQuerySource } from './graph-query-source.js';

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
): FluentGraphQuery {
  const definition = cloneDefinition(initial);

  const query: FluentGraphQuery = {
    get definition() {
      return cloneDefinition(definition);
    },

    nodes(selector) {
      return createFluentGraphQuery(source, { ...definition, nodes: selector });
    },

    where(predicate) {
      return createFluentGraphQuery(source, appendWhere(definition, predicate));
    },

    neighbors(options = {}) {
      return createFluentGraphQuery(source, {
        ...definition,
        neighbors: options,
      });
    },

    relationships(types) {
      return createFluentGraphQuery(source, {
        ...definition,
        relationshipTypes: [...types],
      });
    },

    minConfidence(minimum) {
      return createFluentGraphQuery(source, {
        ...definition,
        minConfidence: minimum,
      });
    },

    minWeight(minimum) {
      return createFluentGraphQuery(source, {
        ...definition,
        minWeight: minimum,
      });
    },

    orderBy(...orders) {
      return createFluentGraphQuery(source, {
        ...definition,
        orderBy: [...orders],
      });
    },

    limit(value) {
      return createFluentGraphQuery(source, { ...definition, limit: value });
    },

    after(cursor) {
      return createFluentGraphQuery(source, { ...definition, after: cursor });
    },

    explain() {
      return { plan: planFluentQuery(definition, source) };
    },

    execute() {
      return executeFluentQueryDefinition(source, definition);
    },

    stream() {
      return streamFluentQueryDefinition(source, definition);
    },

    count() {
      return countFluentQueryDefinition(source, definition);
    },

    async first() {
      const result = await executeFluentQueryDefinition(source, {
        ...definition,
        limit: 1,
      });
      return result.nodes[0];
    },
  };

  return query;
}
