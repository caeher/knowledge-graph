import { KnowledgeGraphConfigurationError } from '@caeher/knowledge-graph-contracts';
import type {
  GraphStorageFieldRef,
  GraphStorageFilter,
  GraphStorageFilterScalar,
  GraphStorageListCommunitiesQuery,
  GraphStorageListDocumentsQuery,
  GraphStorageListEdgesQuery,
  GraphStorageListNodesQuery,
  GraphStorageNeighborDirection,
  GraphStorageTextSearchQuery,
  GraphStorageTraversalQuery,
} from '@caeher/knowledge-graph-contracts';

import {
  KG_COMMUNITY_LABEL,
  KG_DOCUMENT_LABEL,
  KG_GRAPH_META_LABEL,
  KG_NODE_LABEL,
  MAX_TRAVERSAL_HOPS,
  NODE_TEXT_INDEX,
} from './labels.js';
import { fieldKeyForFilter } from './properties.js';

export interface CompiledCypher {
  readonly cypher: string;
  readonly params: Readonly<Record<string, unknown>>;
}

class Params {
  readonly values: Record<string, unknown> = {};
  private index = 0;

  add(value: unknown): string {
    const name = `p${String(this.index)}`;
    this.index += 1;
    this.values[name] = value;
    return `$${name}`;
  }
}

export function assertSafeHopBound(value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > MAX_TRAVERSAL_HOPS) {
    throw new KnowledgeGraphConfigurationError(
      `Neo4j traversal depth must be an integer between 0 and ${String(MAX_TRAVERSAL_HOPS)}.`,
      { context: { maxDepth: value } },
    );
  }
  return value;
}

export function resolveDirection(
  value: GraphStorageNeighborDirection | undefined,
  fallback: GraphStorageNeighborDirection,
): GraphStorageNeighborDirection {
  const direction = value ?? fallback;
  switch (direction) {
    case 'out':
    case 'in':
    case 'both':
      return direction;
    default: {
      const exhaustive: never = direction;
      return exhaustive;
    }
  }
}

export function compileGraphStorageFilter(
  filter: GraphStorageFilter,
  variable: string,
): CompiledCypher {
  const params = new Params();
  const cypher = compileFilter(filter, variable, params);
  return { cypher, params: params.values };
}

export function compileListNodesQuery(
  query: GraphStorageListNodesQuery,
  workspace: string,
  options: { readonly count: boolean },
): CompiledCypher {
  const params = new Params();
  const where = compileEntityWhere({
    params,
    variable: 'n',
    workspace,
    types: query.types,
    filter: query.filter,
    cursor: options.count ? undefined : query.cursor,
    idProperty: 'id',
  });
  if (options.count) {
    return {
      cypher: `MATCH (n:${KG_NODE_LABEL}) WHERE ${where} RETURN count(n) AS count`,
      params: params.values,
    };
  }
  const limit = params.add(query.limit);
  return {
    cypher: `MATCH (n:${KG_NODE_LABEL})
WHERE ${where}
RETURN n {.*} AS node
ORDER BY n.id
LIMIT toInteger(${limit})`,
    params: params.values,
  };
}

export function compileListEdgesQuery(
  query: GraphStorageListEdgesQuery,
  workspace: string,
  options: { readonly count: boolean },
): CompiledCypher {
  const params = new Params();
  const parts = [
    compileEntityWhere({
      params,
      variable: 'r',
      workspace,
      types: query.types,
      filter: query.filter,
      cursor: options.count ? undefined : query.cursor,
      idProperty: 'id',
    }),
  ];
  if (query.sourceIds !== undefined) {
    parts.push(compileIdIn('startNode(r).id', query.sourceIds, params));
  }
  if (query.targetIds !== undefined) {
    parts.push(compileIdIn('endNode(r).id', query.targetIds, params));
  }
  const where = joinAnd(parts);
  if (options.count) {
    return {
      cypher: `MATCH (s:${KG_NODE_LABEL})-[r]->(t:${KG_NODE_LABEL})
WHERE ${where} AND s.workspace = r.workspace AND t.workspace = r.workspace
RETURN count(r) AS count`,
      params: params.values,
    };
  }
  const limit = params.add(query.limit);
  return {
    cypher: `MATCH (s:${KG_NODE_LABEL})-[r]->(t:${KG_NODE_LABEL})
WHERE ${where} AND s.workspace = r.workspace AND t.workspace = r.workspace
RETURN r {.*, source: startNode(r).id, target: endNode(r).id} AS edge
ORDER BY r.id
LIMIT toInteger(${limit})`,
    params: params.values,
  };
}

export function compileListCommunitiesQuery(
  query: GraphStorageListCommunitiesQuery,
  workspace: string,
): CompiledCypher {
  const params = new Params();
  const where = compileEntityWhere({
    params,
    variable: 'c',
    workspace,
    filter: query.filter,
    cursor: query.cursor,
    idProperty: 'id',
  });
  const limit = params.add(query.limit);
  return {
    cypher: `MATCH (c:${KG_COMMUNITY_LABEL})
WHERE ${where}
RETURN c {.*} AS community
ORDER BY c.id
LIMIT toInteger(${limit})`,
    params: params.values,
  };
}

export function compileListDocumentsQuery(
  query: GraphStorageListDocumentsQuery,
  workspace: string,
): CompiledCypher {
  const params = new Params();
  const where = compileEntityWhere({
    params,
    variable: 'd',
    workspace,
    filter: query.filter,
    cursor: query.cursor,
    idProperty: 'documentId',
  });
  const limit = params.add(query.limit);
  return {
    cypher: `MATCH (d:${KG_DOCUMENT_LABEL})
WHERE ${where}
RETURN d {.*} AS document
ORDER BY d.documentId
LIMIT toInteger(${limit})`,
    params: params.values,
  };
}

export function compileTextSearchQuery(
  query: GraphStorageTextSearchQuery,
  workspace: string,
): CompiledCypher {
  const params = new Params();
  const lucene = params.add(toLuceneQuery(query.query));
  const workspaceParam = params.add(workspace);
  const extra: string[] = [`node.workspace = ${workspaceParam}`];
  if (query.types !== undefined) {
    extra.push(compileIdIn('node.type', query.types, params));
  }
  if (query.cursor !== undefined) {
    extra.push(`node.id > ${params.add(query.cursor)}`);
  }
  const limit = params.add(query.limit);
  return {
    cypher: `CALL db.index.fulltext.queryNodes('${NODE_TEXT_INDEX}', ${lucene})
YIELD node
WHERE ${joinAnd(extra)}
RETURN node {.*} AS node
ORDER BY node.id
LIMIT toInteger(${limit})`,
    params: params.values,
  };
}

export function compileNeighborEdgesQuery(
  workspace: string,
  nodeIds: readonly string[],
  direction: GraphStorageNeighborDirection,
  edgeTypes: readonly string[] | undefined,
): CompiledCypher {
  const params = new Params();
  const workspaceParam = params.add(workspace);
  const idsParam = params.add([...nodeIds]);
  const directionParam = params.add(direction);
  const typeClause =
    edgeTypes === undefined ? 'true' : compileIdIn('r.type', edgeTypes, params);
  return {
    cypher: `MATCH (n:${KG_NODE_LABEL})-[r]-(m:${KG_NODE_LABEL})
WHERE n.workspace = ${workspaceParam}
  AND m.workspace = ${workspaceParam}
  AND r.workspace = ${workspaceParam}
  AND n.id IN ${idsParam}
  AND (
    ${directionParam} = 'both'
    OR (${directionParam} = 'out' AND (r.directed = false OR startNode(r) = n))
    OR (${directionParam} = 'in' AND (r.directed = false OR endNode(r) = n))
  )
  AND ${typeClause}
RETURN DISTINCT r {.*, source: startNode(r).id, target: endNode(r).id} AS edge`,
    params: params.values,
  };
}

export function compileTraversalQuery(
  query: GraphStorageTraversalQuery,
  workspace: string,
): CompiledCypher {
  const params = new Params();
  const workspaceParam = params.add(workspace);
  const startIds = params.add([...query.startNodeIds]);
  const direction = resolveDirection(query.direction, 'out');
  const directionParam = params.add(direction);
  const maxDepth = assertSafeHopBound(
    query.maxDepth === undefined
      ? MAX_TRAVERSAL_HOPS
      : Math.min(query.maxDepth, MAX_TRAVERSAL_HOPS),
  );
  const typeClause =
    query.edgeTypes === undefined
      ? 'true'
      : compileIdIn('rels[i].type', query.edgeTypes, params);
  const hopBound = String(maxDepth);
  return {
    cypher: `MATCH (start:${KG_NODE_LABEL})
WHERE start.workspace = ${workspaceParam} AND start.id IN ${startIds}
OPTIONAL MATCH path = (start)-[rels*0..${hopBound}]-(reached:${KG_NODE_LABEL})
WHERE reached.workspace = ${workspaceParam}
  AND ALL(rel IN rels WHERE rel.workspace = ${workspaceParam})
  AND ALL(i IN range(0, size(rels) - 1) WHERE
    (
      ${directionParam} = 'both'
      OR (${directionParam} = 'out' AND (
        rels[i].directed = false OR startNode(rels[i]) = nodes(path)[i]
      ))
      OR (${directionParam} = 'in' AND (
        rels[i].directed = false OR endNode(rels[i]) = nodes(path)[i]
      ))
    )
    AND ${typeClause}
  )
WITH path
WHERE path IS NOT NULL
UNWIND range(0, length(path)) AS depth
WITH nodes(path)[depth] AS node,
     CASE WHEN depth = 0 THEN null ELSE relationships(path)[depth - 1] END AS rel,
     depth
RETURN DISTINCT
  node {.*} AS node,
  CASE WHEN rel IS NULL THEN null
       ELSE rel {.*, source: startNode(rel).id, target: endNode(rel).id}
  END AS edge,
  depth`,
    params: params.values,
  };
}

export function compileGetNodesQuery(
  ids: readonly string[],
  workspace: string,
): CompiledCypher {
  const params = new Params();
  return {
    cypher: `MATCH (n:${KG_NODE_LABEL} {workspace: ${params.add(workspace)}})
WHERE n.id IN ${params.add([...ids])}
RETURN n {.*} AS node`,
    params: params.values,
  };
}

export function compileGetEdgesQuery(
  ids: readonly string[],
  workspace: string,
): CompiledCypher {
  const params = new Params();
  const workspaceParam = params.add(workspace);
  return {
    cypher: `MATCH (s:${KG_NODE_LABEL})-[r]->(t:${KG_NODE_LABEL})
WHERE r.workspace = ${workspaceParam}
  AND s.workspace = ${workspaceParam}
  AND t.workspace = ${workspaceParam}
  AND r.id IN ${params.add([...ids])}
RETURN r {.*, source: startNode(r).id, target: endNode(r).id} AS edge`,
    params: params.values,
  };
}

export function compileUpsertNodeQuery(): string {
  return `MERGE (n:${KG_NODE_LABEL} {workspace: $workspace, id: $id})
WITH n, [label IN labels(n) WHERE label <> '${KG_NODE_LABEL}'] AS extra
FOREACH (old IN extra | REMOVE n:$(old))
SET n:$($type)
SET n = $props`;
}

export function compileUpsertEdgeQuery(): string {
  return `MATCH (s:${KG_NODE_LABEL} {workspace: $workspace, id: $source})
MATCH (t:${KG_NODE_LABEL} {workspace: $workspace, id: $target})
OPTIONAL MATCH ()-[old {workspace: $workspace, id: $id}]->()
DELETE old
WITH s, t
CREATE (s)-[r:$($type)]->(t)
SET r = $props`;
}

export function compileDeleteNodesQuery(cascade: boolean): string {
  if (cascade) {
    return `MATCH (n:${KG_NODE_LABEL} {workspace: $workspace})
WHERE n.id IN $ids
OPTIONAL MATCH (n)-[r]-()
WHERE r.workspace = $workspace
DELETE r, n`;
  }
  return `MATCH (n:${KG_NODE_LABEL} {workspace: $workspace})
WHERE n.id IN $ids
DELETE n`;
}

export function compileDeleteEdgesQuery(): string {
  return `MATCH ()-[r {workspace: $workspace}]->()
WHERE r.id IN $ids
DELETE r`;
}

export function compileMetricsQuery(): string {
  return `OPTIONAL MATCH (n:${KG_NODE_LABEL} {workspace: $workspace})
WITH count(n) AS nodeCount
OPTIONAL MATCH (:${KG_NODE_LABEL} {workspace: $workspace})-[r]->(:${KG_NODE_LABEL} {workspace: $workspace})
WHERE r.workspace = $workspace
WITH nodeCount, count(r) AS edgeCount
OPTIONAL MATCH (c:${KG_COMMUNITY_LABEL} {workspace: $workspace})
WITH nodeCount, edgeCount, count(c) AS communityCount
OPTIONAL MATCH (d:${KG_DOCUMENT_LABEL} {workspace: $workspace})
RETURN nodeCount, edgeCount, communityCount, count(d) AS documentCount`;
}

export function compileUpsertGraphMetadataQuery(): string {
  return `MERGE (g:${KG_GRAPH_META_LABEL} {workspace: $workspace})
SET g = $props`;
}

export function compileGetGraphMetadataQuery(): string {
  return `MATCH (g:${KG_GRAPH_META_LABEL} {workspace: $workspace})
RETURN g {.*} AS metadata`;
}

export function compileUpsertCommunityQuery(): string {
  return `MERGE (c:${KG_COMMUNITY_LABEL} {workspace: $workspace, id: $id})
SET c = $props`;
}

export function compileGetCommunitiesQuery(): string {
  return `MATCH (c:${KG_COMMUNITY_LABEL} {workspace: $workspace})
WHERE c.id IN $ids
RETURN c {.*} AS community`;
}

export function compileDeleteCommunitiesQuery(): string {
  return `MATCH (c:${KG_COMMUNITY_LABEL} {workspace: $workspace})
WHERE c.id IN $ids
DELETE c`;
}

export function compileUpsertDocumentQuery(): string {
  return `MERGE (d:${KG_DOCUMENT_LABEL} {workspace: $workspace, documentId: $documentId})
SET d = $props`;
}

export function compileGetDocumentsQuery(): string {
  return `MATCH (d:${KG_DOCUMENT_LABEL} {workspace: $workspace})
WHERE d.documentId IN $ids
RETURN d {.*} AS document`;
}

export function compileHealthQuery(): string {
  return 'RETURN 1 AS ok';
}

function compileEntityWhere(input: {
  readonly params: Params;
  readonly variable: string;
  readonly workspace: string;
  readonly types?: readonly string[] | undefined;
  readonly filter?: GraphStorageFilter | undefined;
  readonly cursor?: string | undefined;
  readonly idProperty: string;
}): string {
  const parts = [
    `${input.variable}.workspace = ${input.params.add(input.workspace)}`,
  ];
  if (input.types !== undefined) {
    parts.push(
      compileIdIn(`${input.variable}.type`, input.types, input.params),
    );
  }
  if (input.filter !== undefined) {
    parts.push(compileFilter(input.filter, input.variable, input.params));
  }
  if (input.cursor !== undefined) {
    parts.push(
      `${input.variable}.${input.idProperty} > ${input.params.add(input.cursor)}`,
    );
  }
  return joinAnd(parts);
}

function compileIdIn(
  expression: string,
  ids: readonly string[],
  params: Params,
): string {
  if (ids.length === 0) {
    return 'false';
  }
  return `${expression} IN ${params.add([...ids])}`;
}

function compileFilter(
  filter: GraphStorageFilter,
  variable: string,
  params: Params,
): string {
  switch (filter.op) {
    case 'eq':
      return compileEquality(
        filter.field,
        filter.value,
        false,
        variable,
        params,
      );
    case 'ne':
      return compileEquality(
        filter.field,
        filter.value,
        true,
        variable,
        params,
      );
    case 'in':
      return compileIn(filter.field, filter.values, variable, params);
    case 'gt':
      return compileNumericComparison(
        filter.field,
        '>',
        filter.value,
        variable,
        params,
      );
    case 'gte':
      return compileNumericComparison(
        filter.field,
        '>=',
        filter.value,
        variable,
        params,
      );
    case 'lt':
      return compileNumericComparison(
        filter.field,
        '<',
        filter.value,
        variable,
        params,
      );
    case 'lte':
      return compileNumericComparison(
        filter.field,
        '<=',
        filter.value,
        variable,
        params,
      );
    case 'exists':
      return compileExists(filter.field, variable, params);
    case 'and':
      return joinClauses(
        'AND',
        filter.filters.map((child) => compileFilter(child, variable, params)),
        'true',
      );
    case 'or':
      return joinClauses(
        'OR',
        filter.filters.map((child) => compileFilter(child, variable, params)),
        'false',
      );
    case 'not':
      return `NOT (${compileFilter(filter.filter, variable, params)})`;
    default: {
      const exhaustive: never = filter;
      return exhaustive;
    }
  }
}

function compileEquality(
  field: GraphStorageFieldRef,
  value: GraphStorageFilterScalar,
  negated: boolean,
  variable: string,
  params: Params,
): string {
  const inner = compileRawEquality(field, value, variable, params);
  if (!negated) {
    return inner;
  }
  return `NOT (${inner})`;
}

function compileRawEquality(
  field: GraphStorageFieldRef,
  value: GraphStorageFilterScalar,
  variable: string,
  params: Params,
): string {
  if (field.scope === 'content') {
    if (value === null) {
      return 'false';
    }
    return `${variable}.content = ${params.add(value)}`;
  }
  const key = params.add(fieldKeyForFilter(field));
  if (value === null) {
    return `${variable}[${key}] IS NULL`;
  }
  return `${variable}[${key}] = ${params.add(value)}`;
}

function compileIn(
  field: GraphStorageFieldRef,
  values: readonly GraphStorageFilterScalar[],
  variable: string,
  params: Params,
): string {
  if (values.length === 0) {
    return 'false';
  }
  return joinClauses(
    'OR',
    values.map((value) => compileRawEquality(field, value, variable, params)),
    'false',
  );
}

function compileNumericComparison(
  field: GraphStorageFieldRef,
  operator: '>' | '>=' | '<' | '<=',
  value: number,
  variable: string,
  params: Params,
): string {
  if (field.scope === 'content') {
    return 'false';
  }
  const key = params.add(fieldKeyForFilter(field));
  return `(toFloat(${variable}[${key}]) IS NOT NULL AND toFloat(${variable}[${key}]) ${operator} ${params.add(value)})`;
}

function compileExists(
  field: GraphStorageFieldRef,
  variable: string,
  params: Params,
): string {
  if (field.scope === 'content') {
    return `${variable}.content IS NOT NULL`;
  }
  const key = params.add(fieldKeyForFilter(field));
  return `${variable}[${key}] IS NOT NULL`;
}

function joinAnd(parts: readonly string[]): string {
  return joinClauses('AND', parts, 'true');
}

function joinClauses(
  joiner: 'AND' | 'OR',
  parts: readonly string[],
  empty: string,
): string {
  if (parts.length === 0) {
    return empty;
  }
  if (parts.length === 1) {
    return parts[0] ?? empty;
  }
  return parts.map((part) => `(${part})`).join(` ${joiner} `);
}

function toLuceneQuery(raw: string): string {
  const escaped = raw.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
  return `"${escaped}"`;
}
