import {
  KnowledgeGraphConfigurationError,
  KnowledgeGraphValidationError,
} from '@knowledge-graph/contracts';
import type {
  GraphEdge,
  GraphNode,
  JsonValue,
} from '@knowledge-graph/graph-model';

import { assertNotCancelled } from './assert-not-cancelled.js';
import {
  edgeMatchesEvidence,
  nodeMatchesEvidence,
} from './fluent-evidence.js';
import {
  metricsNeeded,
  nodePassesMetricFilter,
  resolveMetricScores,
} from './fluent-metrics.js';
import { createNodeOrder } from './fluent-query-order.js';
import type {
  GraphFluentProjectField,
  GraphFluentQueryDefinition,
  GraphFluentQueryResult,
} from './fluent-query-types.js';
import { findShortestPath } from './shortest-path.js';
import { parseFluentWhereClauses } from './fluent-where.js';
import type { GraphQuerySource } from './graph-query-source.js';
import { loadNodes } from './load-nodes.js';
import { expandNeighborhood } from './neighborhoods.js';
import type { GraphQueryEngineContext } from './query-engine-context.js';
import {
  executeSemanticSearch,
  requireSemanticDependencies,
  type SemanticSearchResult,
} from './semantic-search.js';
import { createTextSearchIndex } from './text-search-index.js';
import { syncTextIndexFromSource } from './text-search-sync.js';
import type { TextSearchHit } from './text-search-types.js';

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
    definition.search === undefined &&
    definition.semantic === undefined &&
    definition.path === undefined &&
    definition.communityId === undefined &&
    definition.evidence === undefined &&
    definition.metricFilter === undefined &&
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

async function applyTextSearch(
  source: GraphQuerySource,
  definition: GraphFluentQueryDefinition,
  context: GraphQueryEngineContext,
  nodes: GraphNode[],
): Promise<{ readonly nodes: GraphNode[]; readonly matches: TextSearchHit[] }> {
  const search = definition.search;
  if (search === undefined) {
    return { nodes, matches: [] };
  }
  const index = context.textIndex ?? createTextSearchIndex({ locale: search.locale });
  if (context.autoSyncTextIndex !== false) {
    await syncTextIndexFromSource(index, source);
  } else {
    for (const node of nodes) {
      index.upsert(node);
    }
  }
  const allowed = new Set(nodes.map((node) => node.id));
  const hits = index
    .search(search.text, {
      ...(search.fields === undefined ? {} : { fields: search.fields }),
      ...(search.mode === undefined ? {} : { mode: search.mode }),
      ...(search.locale === undefined ? {} : { locale: search.locale }),
      ...(search.minScore === undefined ? {} : { minScore: search.minScore }),
    })
    .filter((hit) => allowed.has(hit.nodeId));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const ranked = hits
    .map((hit) => byId.get(hit.nodeId))
    .filter((node): node is GraphNode => node !== undefined);
  return { nodes: ranked, matches: hits };
}

async function selectSemanticNodes(
  source: GraphQuerySource,
  definition: GraphFluentQueryDefinition,
  context: GraphQueryEngineContext,
): Promise<{
  readonly nodes: GraphNode[];
  readonly semantic: SemanticSearchResult;
}> {
  const semantic = definition.semantic;
  if (semantic === undefined) {
    throw new KnowledgeGraphConfigurationError(
      'Semantic node selection requires a semantic clause.',
    );
  }
  const result = await executeSemanticSearch(
    requireSemanticDependencies(context.semantic),
    semantic,
  );
  const loaded = await loadNodes(
    source,
    result.hits.map((hit) => hit.nodeId),
  );
  const where = parseFluentWhereClauses(definition.where);
  const types = resolveNodeTypes(definition);
  const ids = definition.nodes?.ids;
  const nodes = result.hits
    .map((hit) => loaded.get(hit.nodeId))
    .filter((node): node is GraphNode => node !== undefined)
    .filter(
      (node) =>
        (types === undefined || types.includes(node.type)) &&
        (ids === undefined || ids.includes(node.id)) &&
        where.matches(node),
    );
  return { nodes, semantic: result };
}

async function selectPathNodes(
  source: GraphQuerySource,
  definition: GraphFluentQueryDefinition,
): Promise<{ readonly nodes: GraphNode[]; readonly edges: readonly GraphEdge[] }> {
  const path = definition.path;
  if (path === undefined) {
    return { nodes: [], edges: [] };
  }
  const found = await findShortestPath(source, {
    fromNodeId: path.from,
    toNodeId: path.to,
    ...(path.maxLength === undefined ? {} : { maxDepth: path.maxLength }),
    ...(path.relationshipTypes === undefined
      ? {}
      : { edgeTypes: path.relationshipTypes }),
    ...(path.direction === undefined ? {} : { direction: path.direction }),
    signal: source.signal,
  });
  if (found === null) {
    return { nodes: [], edges: [] };
  }
  const loaded = await loadNodes(source, found.nodeIds);
  const where = parseFluentWhereClauses(definition.where);
  const types = resolveNodeTypes(definition);
  const nodes = found.nodeIds
    .map((id) => loaded.get(id))
    .filter((node): node is GraphNode => node !== undefined)
    .filter(
      (node) =>
        (types === undefined || types.includes(node.type)) &&
        where.matches(node),
    );
  return { nodes, edges: found.edges };
}

async function filterCommunity(
  source: GraphQuerySource,
  definition: GraphFluentQueryDefinition,
  nodes: GraphNode[],
): Promise<GraphNode[]> {
  if (definition.communityId === undefined) {
    return nodes;
  }
  if (source.getCommunity === undefined) {
    throw new KnowledgeGraphConfigurationError(
      'This graph query source cannot resolve communities.',
    );
  }
  const community = await source.getCommunity(definition.communityId);
  if (community === undefined) {
    return [];
  }
  const members = new Set(community.memberNodeIds);
  return nodes.filter((node) => members.has(node.id));
}

function projectNode(
  node: GraphNode,
  fields: readonly GraphFluentProjectField[],
): Readonly<Record<string, JsonValue>> {
  const projected: Record<string, JsonValue> = {};
  for (const field of fields) {
    switch (field) {
      case 'id':
        projected['id'] = node.id;
        break;
      case 'label':
        projected['label'] = node.label;
        break;
      case 'type':
        projected['type'] = node.type;
        break;
      case 'content':
        projected['content'] = node.content ?? null;
        break;
      case 'weight':
        projected['weight'] = node.weight;
        break;
      case 'properties':
        projected['properties'] = node.properties;
        break;
      case 'metadata':
        projected['metadata'] = node.metadata;
        break;
      case 'provenance':
        projected['provenance'] = JSON.parse(
          JSON.stringify(node.provenance),
        ) as JsonValue;
        break;
      default: {
        const _exhaustive: never = field;
        return _exhaustive;
      }
    }
  }
  return projected;
}

export async function executeFluentQueryDefinition(
  source: GraphQuerySource,
  definition: GraphFluentQueryDefinition,
  context: GraphQueryEngineContext = {},
): Promise<GraphFluentQueryResult> {
  const { limit, after } = definition;
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 0)) {
    throw new KnowledgeGraphValidationError([
      { path: 'limit', reason: 'Expected a non-negative integer.' },
    ]);
  }
  assertNotCancelled(source.signal);

  let semanticResult: SemanticSearchResult | undefined;
  let nodes: GraphNode[];
  let edges: readonly GraphEdge[] = [];
  if (definition.semantic !== undefined) {
    const selected = await selectSemanticNodes(source, definition, context);
    nodes = selected.nodes;
    semanticResult = selected.semantic;
  } else if (definition.path !== undefined) {
    const selected = await selectPathNodes(source, definition);
    nodes = selected.nodes;
    edges = selected.edges;
  } else {
    nodes = await selectNodes(source, definition);
  }
  nodes = await filterCommunity(source, definition, nodes);
  nodes = nodes.filter((node) =>
    nodeMatchesEvidence(node, definition.evidence),
  );
  const searched = await applyTextSearch(source, definition, context, nodes);
  nodes = searched.nodes;
  const searchMatches = searched.matches;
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
    nodes = [...neighborhood.nodes].filter((node) =>
      nodeMatchesEvidence(node, definition.evidence),
    );
    edges = neighborhood.edges.filter((edge) =>
      edgeMatchesEvidence(edge, definition.evidence),
    );
  } else {
    edges = edges.filter((edge) => edgeMatchesEvidence(edge, definition.evidence));
  }

  const neededMetrics = metricsNeeded(
    definition.orderBy,
    definition.metricFilter,
  );
  if (neededMetrics.length > 0 && nodes.length > 0) {
    const nodeIds = new Set(nodes.map((node) => node.id));
    if (edges.length === 0) {
      const neighbors = await source.getNeighbors({
        nodeIds: [...nodeIds],
        direction: 'both',
        includeNodes: false,
      });
      edges = neighbors.edges.filter(
        (edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target),
      );
    } else {
      edges = edges.filter(
        (edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target),
      );
    }
  }
  const metricScores =
    neededMetrics.length === 0
      ? new Map()
      : await resolveMetricScores(
          nodes,
          edges,
          neededMetrics,
          context.analytics,
          context.analyticsCtx,
        );
  nodes = nodes.filter((node) =>
    nodePassesMetricFilter(node, definition.metricFilter, metricScores),
  );

  const aggregates =
    definition.aggregate === undefined
      ? undefined
      : {
          ...(definition.aggregate.count === false
            ? {}
            : { count: nodes.length }),
          ...(definition.aggregate.by === undefined
            ? {}
            : {
                by: nodes.reduce<Record<string, number>>((counts, node) => {
                  const key =
                    definition.aggregate?.by === 'label'
                      ? node.label
                      : node.type;
                  counts[key] = (counts[key] ?? 0) + 1;
                  return counts;
                }, {}),
              }),
        };

  const order = createNodeOrder(definition.orderBy, metricScores);
  const relevanceOrder =
    (definition.search !== undefined || definition.semantic !== undefined) &&
    (definition.orderBy?.length ?? 0) === 0;
  const sorted = relevanceOrder ? nodes : order.sort(nodes);
  const start =
    after === undefined
      ? 0
      : relevanceOrder
        ? (() => {
            const index = sorted.findIndex((node) => node.id === after);
            return index === -1 ? sorted.length : index + 1;
          })()
        : order.startAfter(sorted, after);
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

  const pageIds = new Set(page.map((node) => node.id));
  const projectedFields = definition.project;
  return {
    nodes: page,
    edges: pageEdges,
    nextCursor:
      end < sorted.length && last !== undefined
        ? order.cursorOf(last)
        : undefined,
    ...(definition.search === undefined
      ? {}
      : {
          search: {
            matches: searchMatches.filter((hit) => pageIds.has(hit.nodeId)),
          },
        }),
    ...(semanticResult === undefined
      ? {}
      : {
          semantic: {
            matches: semanticResult.hits.filter((hit) =>
              pageIds.has(hit.nodeId),
            ),
            partial: semanticResult.partial,
            plan: semanticResult.plan,
          },
        }),
    ...(projectedFields === undefined
      ? {}
      : {
          projection: page.map((node) => projectNode(node, projectedFields)),
        }),
    ...(aggregates === undefined ? {} : { aggregates }),
  };
}

/** Total de nodos que cumplen la consulta, sin tener en cuenta la paginación. */
export async function countFluentQueryDefinition(
  source: GraphQuerySource,
  definition: GraphFluentQueryDefinition,
  context: GraphQueryEngineContext = {},
): Promise<number> {
  assertNotCancelled(source.signal);
  if (canDelegateCount(source, definition)) {
    return source.countNodes!({
      types: resolveNodeTypes(definition),
      filter: parseFluentWhereClauses(definition.where).storageFilter,
      limit: Number.MAX_SAFE_INTEGER,
    });
  }
  const result = await executeFluentQueryDefinition(
    source,
    {
      ...definition,
      limit: undefined,
      after: undefined,
    },
    context,
  );
  return result.nodes.length;
}

export async function* streamFluentQueryDefinition(
  source: GraphQuerySource,
  definition: GraphFluentQueryDefinition,
  context: GraphQueryEngineContext = {},
): AsyncGenerator<GraphNode> {
  const result = await executeFluentQueryDefinition(
    source,
    definition,
    context,
  );
  for (const node of result.nodes) {
    assertNotCancelled(source.signal);
    yield node;
  }
}
