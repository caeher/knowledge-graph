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

export interface CompiledSql {
  readonly sql: string;
  readonly params: readonly unknown[];
}

export function jsonArrayParam(values: readonly unknown[]): string {
  return JSON.stringify(values);
}

export function toJsonPath(path: string): string {
  const segments = path.split('.').filter((segment) => segment.length > 0);
  if (segments.length === 0) {
    return '$';
  }
  return `$.${segments.join('.')}`;
}

export function compileGraphStorageFilter(
  filter: GraphStorageFilter,
): CompiledSql {
  switch (filter.op) {
    case 'eq':
      return compileEquality(filter.field, filter.value, false);
    case 'ne':
      return compileEquality(filter.field, filter.value, true);
    case 'in':
      return compileIn(filter.field, filter.values);
    case 'gt':
      return compileNumericComparison(filter.field, '>', filter.value);
    case 'gte':
      return compileNumericComparison(filter.field, '>=', filter.value);
    case 'lt':
      return compileNumericComparison(filter.field, '<', filter.value);
    case 'lte':
      return compileNumericComparison(filter.field, '<=', filter.value);
    case 'exists':
      return compileExists(filter.field);
    case 'and':
      return combineClauses(
        'AND',
        filter.filters.map((child) => compileGraphStorageFilter(child)),
        '1',
      );
    case 'or':
      return combineClauses(
        'OR',
        filter.filters.map((child) => compileGraphStorageFilter(child)),
        '0',
      );
    case 'not': {
      const inner = compileGraphStorageFilter(filter.filter);
      return { sql: `NOT (${inner.sql})`, params: inner.params };
    }
    default: {
      const exhaustive: never = filter;
      return exhaustive;
    }
  }
}

export function compileListNodesWhere(
  query: GraphStorageListNodesQuery,
  workspace: string,
): CompiledSql {
  return compileEntityListWhere({
    workspace,
    types: query.types,
    filter: query.filter,
    cursor: query.cursor,
    idColumn: 'id',
  });
}

export function compileListEdgesWhere(
  query: GraphStorageListEdgesQuery,
  workspace: string,
): CompiledSql {
  const parts: CompiledSql[] = [
    compileEntityListWhere({
      workspace,
      types: query.types,
      filter: query.filter,
      cursor: query.cursor,
      idColumn: 'id',
    }),
  ];
  if (query.sourceIds !== undefined) {
    parts.push(compileIdList('source', query.sourceIds));
  }
  if (query.targetIds !== undefined) {
    parts.push(compileIdList('target', query.targetIds));
  }
  return combineClauses('AND', parts, '1');
}

export function compileListCommunitiesWhere(
  query: GraphStorageListCommunitiesQuery,
  workspace: string,
): CompiledSql {
  return compileEntityListWhere({
    workspace,
    filter: query.filter,
    cursor: query.cursor,
    idColumn: 'id',
  });
}

export function compileListDocumentsWhere(
  query: GraphStorageListDocumentsQuery,
  workspace: string,
): CompiledSql {
  return compileEntityListWhere({
    workspace,
    filter: query.filter,
    cursor: query.cursor,
    idColumn: 'document_id',
  });
}

export function compileTextSearchWhere(
  query: GraphStorageTextSearchQuery,
  workspace: string,
): CompiledSql {
  const parts: CompiledSql[] = [
    { sql: 'n.workspace = ?', params: [workspace] },
    { sql: 'nodes_fts MATCH ?', params: [toFtsMatchQuery(query.query)] },
  ];
  if (query.types !== undefined) {
    parts.push(compileIdList('n.type', query.types));
  }
  if (query.cursor !== undefined) {
    parts.push({ sql: 'n.id > ?', params: [query.cursor] });
  }
  return combineClauses('AND', parts, '1');
}

export function compileRecursiveTraversalSql(
  query: GraphStorageTraversalQuery,
  workspace: string,
): CompiledSql {
  const direction = resolveDirection(query.direction, 'out');
  const startJson = jsonArrayParam(query.startNodeIds);
  const hasEdgeTypes = query.edgeTypes === undefined ? 0 : 1;
  const edgeTypesJson = jsonArrayParam(query.edgeTypes ?? []);
  const directionSql = `(
      (? = 'out' AND (
        (e.directed = 1 AND e.source = walk.node_id) OR
        (e.directed = 0 AND (e.source = walk.node_id OR e.target = walk.node_id))
      ))
      OR (? = 'in' AND (
        (e.directed = 1 AND e.target = walk.node_id) OR
        (e.directed = 0 AND (e.source = walk.node_id OR e.target = walk.node_id))
      ))
      OR (? = 'both' AND (e.source = walk.node_id OR e.target = walk.node_id))
    )`;
  const typeSql = '(? = 0 OR e.type IN (SELECT value FROM json_each(?)))';
  if (query.maxDepth === undefined) {
    return {
      sql: `WITH RECURSIVE walk(node_id) AS (
  SELECT n.id
  FROM nodes n
  WHERE n.workspace = ?
    AND n.id IN (SELECT value FROM json_each(?))
  UNION
  SELECT CASE WHEN e.source = walk.node_id THEN e.target ELSE e.source END
  FROM walk
  INNER JOIN edges e
    ON e.workspace = ?
   AND ${directionSql}
   AND ${typeSql}
)
SELECT node_id FROM walk`,
      params: [
        workspace,
        startJson,
        workspace,
        direction,
        direction,
        direction,
        hasEdgeTypes,
        edgeTypesJson,
      ],
    };
  }
  return {
    sql: `WITH RECURSIVE walk(node_id, depth) AS (
  SELECT n.id, 0
  FROM nodes n
  WHERE n.workspace = ?
    AND n.id IN (SELECT value FROM json_each(?))
  UNION ALL
  SELECT CASE WHEN e.source = walk.node_id THEN e.target ELSE e.source END,
         walk.depth + 1
  FROM walk
  INNER JOIN edges e
    ON e.workspace = ?
   AND ${directionSql}
   AND ${typeSql}
  WHERE walk.depth < ?
)
SELECT node_id, MIN(depth) AS depth FROM walk GROUP BY node_id`,
    params: [
      workspace,
      startJson,
      workspace,
      direction,
      direction,
      direction,
      hasEdgeTypes,
      edgeTypesJson,
      query.maxDepth,
    ],
  };
}

export function compileNeighborEdgesWhere(
  workspace: string,
  nodeIds: readonly string[],
  direction: GraphStorageNeighborDirection,
  edgeTypes: readonly string[] | undefined,
): CompiledSql {
  const nodeJson = jsonArrayParam(nodeIds);
  const hasEdgeTypes = edgeTypes === undefined ? 0 : 1;
  const sql = `workspace = ?
  AND (
    (? = 'out' AND (
      (directed = 1 AND source IN (SELECT value FROM json_each(?))) OR
      (directed = 0 AND (
        source IN (SELECT value FROM json_each(?)) OR
        target IN (SELECT value FROM json_each(?))
      ))
    ))
    OR (? = 'in' AND (
      (directed = 1 AND target IN (SELECT value FROM json_each(?))) OR
      (directed = 0 AND (
        source IN (SELECT value FROM json_each(?)) OR
        target IN (SELECT value FROM json_each(?))
      ))
    ))
    OR (? = 'both' AND (
      source IN (SELECT value FROM json_each(?)) OR
      target IN (SELECT value FROM json_each(?))
    ))
  )
  AND (? = 0 OR type IN (SELECT value FROM json_each(?)))`;
  return {
    sql,
    params: [
      workspace,
      direction,
      nodeJson,
      nodeJson,
      nodeJson,
      direction,
      nodeJson,
      nodeJson,
      nodeJson,
      direction,
      nodeJson,
      nodeJson,
      hasEdgeTypes,
      jsonArrayParam(edgeTypes ?? []),
    ],
  };
}

export function toFtsMatchQuery(raw: string): string {
  return `"${raw.replaceAll('"', '""')}"`;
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

function compileEntityListWhere(input: {
  readonly workspace: string;
  readonly types?: readonly string[] | undefined;
  readonly filter?: GraphStorageFilter | undefined;
  readonly cursor?: string | undefined;
  readonly idColumn: string;
}): CompiledSql {
  const parts: CompiledSql[] = [
    { sql: 'workspace = ?', params: [input.workspace] },
  ];
  if (input.types !== undefined) {
    parts.push(compileIdList('type', input.types));
  }
  if (input.filter !== undefined) {
    parts.push(compileGraphStorageFilter(input.filter));
  }
  if (input.cursor !== undefined) {
    parts.push({ sql: `${input.idColumn} > ?`, params: [input.cursor] });
  }
  return combineClauses('AND', parts, '1');
}

function compileIdList(column: string, ids: readonly string[]): CompiledSql {
  if (ids.length === 0) {
    return { sql: '0', params: [] };
  }
  return {
    sql: `${column} IN (SELECT value FROM json_each(?))`,
    params: [jsonArrayParam(ids)],
  };
}

function combineClauses(
  joiner: 'AND' | 'OR',
  parts: readonly CompiledSql[],
  emptySql: string,
): CompiledSql {
  if (parts.length === 0) {
    return { sql: emptySql, params: [] };
  }
  if (parts.length === 1) {
    const only = parts[0];
    if (only === undefined) {
      return { sql: emptySql, params: [] };
    }
    return only;
  }
  return {
    sql: parts.map((part) => `(${part.sql})`).join(` ${joiner} `),
    params: parts.flatMap((part) => part.params),
  };
}

function compileEquality(
  field: GraphStorageFieldRef,
  value: GraphStorageFilterScalar,
  negated: boolean,
): CompiledSql {
  const inner = compileRawEquality(field, value);
  if (!negated) {
    return inner;
  }
  return { sql: `NOT (${inner.sql})`, params: inner.params };
}

function compileRawEquality(
  field: GraphStorageFieldRef,
  value: GraphStorageFilterScalar,
): CompiledSql {
  if (field.scope === 'content') {
    if (value === null) {
      return { sql: '0', params: [] };
    }
    return { sql: 'content = ?', params: [value] };
  }
  const json = jsonField(field);
  if (value === null) {
    return { sql: `${json.typeSql} = 'null'`, params: [json.path] };
  }
  if (typeof value === 'boolean') {
    return {
      sql: `${json.typeSql} = ?`,
      params: [json.path, value ? 'true' : 'false'],
    };
  }
  if (typeof value === 'number') {
    return {
      sql: `(${json.typeSql} IN ('integer', 'real') AND ${json.extractSql} = ?)`,
      params: [json.path, json.path, value],
    };
  }
  return {
    sql: `(${json.typeSql} = 'text' AND ${json.extractSql} = ?)`,
    params: [json.path, json.path, value],
  };
}

function compileIn(
  field: GraphStorageFieldRef,
  values: readonly GraphStorageFilterScalar[],
): CompiledSql {
  if (values.length === 0) {
    return { sql: '0', params: [] };
  }
  return combineClauses(
    'OR',
    values.map((value) => compileRawEquality(field, value)),
    '0',
  );
}

function compileNumericComparison(
  field: GraphStorageFieldRef,
  operator: '>' | '>=' | '<' | '<=',
  value: number,
): CompiledSql {
  if (field.scope === 'content') {
    return { sql: '0', params: [] };
  }
  const json = jsonField(field);
  return {
    sql: `(${json.typeSql} IN ('integer', 'real') AND ${json.extractSql} ${operator} ?)`,
    params: [json.path, json.path, value],
  };
}

function compileExists(field: GraphStorageFieldRef): CompiledSql {
  if (field.scope === 'content') {
    return { sql: 'content IS NOT NULL', params: [] };
  }
  const json = jsonField(field);
  return { sql: `${json.typeSql} IS NOT NULL`, params: [json.path] };
}

function jsonField(field: GraphStorageFieldRef): {
  readonly extractSql: string;
  readonly typeSql: string;
  readonly path: string;
} {
  const column = jsonColumn(field.scope);
  const path = toJsonPath(field.path);
  return {
    extractSql: `json_extract(${column}, ?)`,
    typeSql: `json_type(${column}, ?)`,
    path,
  };
}

function jsonColumn(
  scope: GraphStorageFieldRef['scope'],
): 'properties' | 'metadata' {
  switch (scope) {
    case 'properties':
      return 'properties';
    case 'metadata':
      return 'metadata';
    case 'content':
      throw new Error('content is not a JSON column');
    default: {
      const exhaustive: never = scope;
      return exhaustive;
    }
  }
}
