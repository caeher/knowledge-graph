import {
  KnowledgeGraphConfigurationError,
  KnowledgeGraphValidationError,
} from '@knowledge-graph/contracts';
import type { GraphEdge, GraphNode } from '@knowledge-graph/graph-model';

import { assertNotCancelled } from './assert-not-cancelled.js';
import { createNodeOrder } from './fluent-query-order.js';
import type {
  GraphFluentQueryDefinition,
  GraphFluentQueryResult,
} from './fluent-query-types.js';
import { parseFluentWhereClauses } from './fluent-where.js';
import type { GraphQuerySource } from './graph-query-source.js';
import { loadNodes } from './load-nodes.js';
import { expandNeighborhood } from './neighborhoods.js';

const DEFAULT_LIST_PAGE = 250;

export function resolveNodeTypes(
  definition: GraphFluentQueryDefinition,
): readonly string[] | undefined {
  const selector = definition.nodes;
  return (
    selector?.types ??
    (selector?.type === undefined ? undefined : [selector.type])
  );
}

export function expandsNeighbors(
  definition: GraphFluentQueryDefinition,
): boolean {
  return (
    definition.neighbors !== undefined && (definition.neighbors.depth ?? 1) > 0
  );
}

/** El recuento equivale a `countNodes` si nada queda por resolver en memoria. */
export function canDelegateCount(
  source: GraphQuerySource,
  definition: GraphFluentQueryDefinition,
): boolean {
  return (
    source.countNodes !== undefined &&
    definition.nodes?.ids === undefined &&
    !expandsNeighbors(definition) &&
    parseFluentWhereClauses(definition.where).fullyDelegated
  );
}

function passesThresholds(
  edge: GraphEdge,
  definition: GraphFluentQueryDefinition,
): boolean {
  return (
    edge.confidence >= (definition.minConfidence ?? -Infinity) &&
    edge.weight >= (definition.minWeight ?? -Infinity)
  );
}

async function selectNodes(
  source: GraphQuerySource,
  definition: GraphFluentQueryDefinition,
): Promise<GraphNode[]> {
  const where = parseFluentWhereClauses(definition.where);
  const types = resolveNodeTypes(definition);
  const ids = definition.nodes?.ids;

  if (ids !== undefined) {
    const nodes = await loadNodes(source, ids);
    return [...nodes.values()].filter(
      (node) =>
        (types === undefined || types.includes(node.type)) &&
        where.matches(node),
    );
  }

  if (source.listNodes === undefined) {
    throw new KnowledgeGraphConfigurationError(
      'This graph query source cannot list nodes; select them by id.',
    );
  }

  const selected: GraphNode[] = [];
  let cursor: string | undefined;
  do {
    assertNotCancelled(source.signal);
    const page = await source.listNodes({
      types,
      filter: where.storageFilter,
      cursor,
      limit: DEFAULT_LIST_PAGE,
    });
    for (const node of page.items) {
      if (where.matches(node)) {
        selected.push(node);
      }
    }
    cursor = page.nextCursor;
  } while (cursor !== undefined);
  return selected;
}

export async function executeFluentQueryDefinition(
  source: GraphQuerySource,
  definition: GraphFluentQueryDefinition,
): Promise<GraphFluentQueryResult> {
  const { limit, after } = definition;
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 0)) {
    throw new KnowledgeGraphValidationError([
      { path: 'limit', reason: 'Expected a non-negative integer.' },
    ]);
  }
  assertNotCancelled(source.signal);

  let nodes = await selectNodes(source, definition);
  let edges: readonly GraphEdge[] = [];
  if (expandsNeighbors(definition) && nodes.length > 0) {
    const neighborhood = await expandNeighborhood(source, {
      nodeIds: nodes.map((node) => node.id),
      depth: definition.neighbors?.depth ?? 1,
      direction: definition.neighbors?.direction ?? 'both',
      edgeTypes:
        definition.relationshipTypes?.length === 0
          ? undefined
          : definition.relationshipTypes,
      // Se aplica al expandir: una relación descartada no debe alcanzar nodos.
      edgeFilter: (edge) => passesThresholds(edge, definition),
      signal: source.signal,
    });
    nodes = [...neighborhood.nodes];
    edges = neighborhood.edges;
  }

  const order = createNodeOrder(definition.orderBy);
  const sorted = order.sort(nodes);
  const start = after === undefined ? 0 : order.startAfter(sorted, after);
  const end =
    limit === undefined
      ? sorted.length
      : Math.min(start + limit, sorted.length);
  const page = sorted.slice(start, end);
  const last = page.at(-1);

  // Cada relación aparece una vez: en la página donde se completa con su segundo
  // extremo. Así ninguna apunta a un nodo que aún no se ha entregado.
  const position = new Map(sorted.map((node, index) => [node.id, index]));
  const pageEdges = edges.filter((edge) => {
    const completedAt = Math.max(
      position.get(edge.source) ?? Infinity,
      position.get(edge.target) ?? Infinity,
    );
    return completedAt >= start && completedAt < end;
  });

  return {
    nodes: page,
    edges: pageEdges,
    nextCursor:
      end < sorted.length && last !== undefined
        ? order.cursorOf(last)
        : undefined,
  };
}

/** Total de nodos que cumplen la consulta, sin tener en cuenta la paginación. */
export async function countFluentQueryDefinition(
  source: GraphQuerySource,
  definition: GraphFluentQueryDefinition,
): Promise<number> {
  assertNotCancelled(source.signal);
  if (canDelegateCount(source, definition)) {
    return source.countNodes!({
      types: resolveNodeTypes(definition),
      filter: parseFluentWhereClauses(definition.where).storageFilter,
      limit: Number.MAX_SAFE_INTEGER,
    });
  }
  const result = await executeFluentQueryDefinition(source, {
    ...definition,
    limit: undefined,
    after: undefined,
  });
  return result.nodes.length;
}

export async function* streamFluentQueryDefinition(
  source: GraphQuerySource,
  definition: GraphFluentQueryDefinition,
): AsyncGenerator<GraphNode> {
  const result = await executeFluentQueryDefinition(source, definition);
  for (const node of result.nodes) {
    assertNotCancelled(source.signal);
    yield node;
  }
}
