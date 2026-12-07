import type {
  GraphStorageListNodesQuery,
  GraphStoragePage,
} from '@knowledge-graph/contracts';
import type { GraphEdge, GraphNode } from '@knowledge-graph/graph-model';

import { assertNotCancelled } from './assert-not-cancelled.js';
import { expandNeighborhood } from './neighborhoods.js';
import type {
  GraphFluentOrderBy,
  GraphFluentQueryDefinition,
  GraphFluentQueryResult,
} from './fluent-query-types.js';
import {
  matchesParsedFluentWhere,
  parseFluentWhereClauses,
} from './fluent-where.js';
import type { GraphQuerySource } from './graph-query-source.js';

const DEFAULT_LIST_PAGE = 250;

function resolveNodeTypes(
  definition: GraphFluentQueryDefinition,
): readonly string[] | undefined {
  const selector = definition.nodes;
  if (selector === undefined) {
    return undefined;
  }
  if (selector.types !== undefined) {
    return selector.types;
  }
  if (selector.type !== undefined) {
    return [selector.type];
  }
  return undefined;
}

function edgePassesThresholds(
  edge: GraphEdge,
  definition: GraphFluentQueryDefinition,
): boolean {
  if (
    definition.relationshipTypes !== undefined &&
    definition.relationshipTypes.length > 0 &&
    !definition.relationshipTypes.includes(edge.type)
  ) {
    return false;
  }
  if (
    definition.minConfidence !== undefined &&
    edge.confidence < definition.minConfidence
  ) {
    return false;
  }
  if (
    definition.minWeight !== undefined &&
    edge.weight < definition.minWeight
  ) {
    return false;
  }
  return true;
}

function readOrderValue(
  node: GraphNode,
  order: GraphFluentOrderBy,
): string | number {
  const field = order.field;
  if (typeof field === 'object') {
    const value = node.properties[field.property];
    if (typeof value === 'number' || typeof value === 'string') {
      return value;
    }
    return '';
  }
  switch (field) {
    case 'id':
      return node.id;
    case 'label':
      return node.label;
    case 'type':
      return node.type;
    case 'weight':
      return node.weight;
    case 'createdAt':
      return node.createdAt;
    case 'updatedAt':
      return node.updatedAt;
    default: {
      const _exhaustive: never = field;
      return _exhaustive;
    }
  }
}

function compareOrderValues(a: string | number, b: string | number): number {
  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }
  return String(a).localeCompare(String(b));
}

function sortNodes(
  nodes: readonly GraphNode[],
  orderBy: readonly GraphFluentOrderBy[] | undefined,
): GraphNode[] {
  const sorted = [...nodes];
  const orders =
    orderBy !== undefined && orderBy.length > 0
      ? orderBy
      : [{ field: 'id' as const, direction: 'asc' as const }];
  sorted.sort((left, right) => {
    for (const order of orders) {
      const direction = order.direction ?? 'asc';
      const cmp = compareOrderValues(
        readOrderValue(left, order),
        readOrderValue(right, order),
      );
      if (cmp !== 0) {
        return direction === 'desc' ? -cmp : cmp;
      }
    }
    return left.id.localeCompare(right.id);
  });
  return sorted;
}

async function listAllMatchingNodes(
  source: GraphQuerySource,
  definition: GraphFluentQueryDefinition,
): Promise<GraphNode[]> {
  const signal = source.signal;
  assertNotCancelled(signal);
  const parsedWhere = parseFluentWhereClauses(definition.where);
  const types = resolveNodeTypes(definition);
  const selectorIds = definition.nodes?.ids;

  if (selectorIds !== undefined) {
    const nodes: GraphNode[] = [];
    for (const id of selectorIds) {
      const node = await source.getNode(id);
      if (node === undefined) {
        continue;
      }
      if (types !== undefined && !types.includes(node.type)) {
        continue;
      }
      if (!matchesParsedFluentWhere(parsedWhere, node)) {
        continue;
      }
      nodes.push(node);
    }
    return nodes;
  }

  if (typeof source.listNodes !== 'function') {
    return [];
  }

  const collected: GraphNode[] = [];
  let cursor: string | undefined;
  for (;;) {
    const query: GraphStorageListNodesQuery = {
      types,
      filter: parsedWhere.storageFilter,
      cursor,
      limit: DEFAULT_LIST_PAGE,
    };
    const page: GraphStoragePage<GraphNode> = await source.listNodes(query);
    for (const node of page.items) {
      if (!matchesParsedFluentWhere(parsedWhere, node)) {
        continue;
      }
      collected.push(node);
    }
    if (page.nextCursor === undefined) {
      break;
    }
    cursor = page.nextCursor;
  }
  return collected;
}

async function executeFluentQuery(
  source: GraphQuerySource,
  definition: GraphFluentQueryDefinition,
): Promise<GraphFluentQueryResult> {
  const signal = source.signal;
  assertNotCancelled(signal);

  let seeds = await listAllMatchingNodes(source, definition);
  const hasNeighbors =
    definition.neighbors !== undefined && (definition.neighbors.depth ?? 1) > 0;

  let edges: GraphEdge[] = [];
  if (hasNeighbors && seeds.length > 0) {
    const neighborhood = await expandNeighborhood(source, {
      nodeIds: seeds.map((node) => node.id),
      depth: definition.neighbors?.depth ?? 1,
      direction: definition.neighbors?.direction ?? 'both',
      edgeTypes: definition.relationshipTypes,
      signal,
    });
    edges = neighborhood.edges.filter((edge) =>
      edgePassesThresholds(edge, definition),
    );
    const nodeById = new Map<string, GraphNode>();
    for (const node of seeds) {
      nodeById.set(node.id, node);
    }
    for (const node of neighborhood.nodes) {
      nodeById.set(node.id, node);
    }
    seeds = [...nodeById.values()];
  }

  const sorted = sortNodes(seeds, definition.orderBy);
  const afterCursor = definition.after;
  let start = 0;
  if (afterCursor !== undefined) {
    const index = sorted.findIndex((node) => node.id > afterCursor);
    start = index === -1 ? sorted.length : index;
  }
  const take = definition.limit ?? sorted.length - start;
  const slice = sorted.slice(start, start + take);
  const last = slice.at(-1);
  const hasMore = start + take < sorted.length;

  return {
    nodes: slice,
    edges,
    nextCursor: hasMore && last !== undefined ? last.id : undefined,
  };
}

export async function executeFluentQueryDefinition(
  source: GraphQuerySource,
  definition: GraphFluentQueryDefinition,
): Promise<GraphFluentQueryResult> {
  return executeFluentQuery(source, definition);
}

export async function countFluentQueryDefinition(
  source: GraphQuerySource,
  definition: GraphFluentQueryDefinition,
): Promise<number> {
  const withoutPagination: GraphFluentQueryDefinition = {
    ...definition,
    limit: undefined,
    after: undefined,
  };
  const result = await executeFluentQuery(source, withoutPagination);
  return result.nodes.length;
}

export async function* streamFluentQueryDefinition(
  source: GraphQuerySource,
  definition: GraphFluentQueryDefinition,
): AsyncGenerator<GraphNode> {
  const withoutPagination: GraphFluentQueryDefinition = {
    ...definition,
    limit: undefined,
    after: undefined,
  };
  const result = await executeFluentQuery(source, withoutPagination);
  const sorted = sortNodes(result.nodes, definition.orderBy);
  const afterCursor = definition.after;
  let start = 0;
  if (afterCursor !== undefined) {
    const index = sorted.findIndex((node) => node.id > afterCursor);
    start = index === -1 ? sorted.length : index;
  }
  const take = definition.limit ?? sorted.length - start;
  for (const node of sorted.slice(start, start + take)) {
    yield node;
  }
}
