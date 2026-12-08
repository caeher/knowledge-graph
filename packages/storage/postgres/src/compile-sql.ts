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

import { quoteIdent } from './quote-ident.js';

export interface CompiledSql {
  readonly sql: string;
  readonly params: readonly unknown[];
}

export interface PostgresTableNames {
  readonly nodes: string;
  readonly edges: string;
  readonly communities: string;
  readonly documents: string;
  readonly graphMetadata: string;
  readonly schemaMigrations: string;
  readonly mergeProvenance: string;
}

export function qualifyTables(schema: string): PostgresTableNames {
  const quoted = quoteIdent(schema, 'schema');
  return {
    nodes: `${quoted}.nodes`,
    edges: `${quoted}.edges`,
    communities: `${quoted}.communities`,
    documents: `${quoted}.documents`,
    graphMetadata: `${quoted}.graph_metadata`,
    schemaMigrations: `${quoted}.schema_migrations`,
    mergeProvenance: `${quoted}.merge_provenance`,
  };
}

export function toJsonbPath(path: string): readonly string[] {
  return path.split('.').filter((segment) => segment.length > 0);
}

export function toPgPlaceholders(compiled: CompiledSql): CompiledSql {
  let index = 0;
  const sql = compiled.sql.replace(/\?/g, () => {
    index += 1;
    return `$${String(index)}`;
  });
  return { sql, params: compiled.params };
}

export function compileGraphStorageFilter(
  filter: GraphStorageFilter,
): CompiledSql {
  return toPgPlaceholders(compileFilter(filter));
}

export function compileListNodesWhere(
  query: GraphStorageListNodesQuery,
  workspace: string,
): CompiledSql {
  return toPgPlaceholders(
    compileEntityListWhere({
      workspace,
      types: query.types,
      filter: query.filter,
      cursor: query.cursor,
      idColumn: 'id',
    }),
  );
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
  return toPgPlaceholders(combineClauses('AND', parts, 'TRUE'));
}

export function compileListCommunitiesWhere(
  query: GraphStorageListCommunitiesQuery,
  workspace: string,
): CompiledSql {
  return toPgPlaceholders(
    compileEntityListWhere({
      workspace,
      filter: query.filter,
      cursor: query.cursor,
      idColumn: 'id',
    }),
  );
}

export function compileListDocumentsWhere(
  query: GraphStorageListDocumentsQuery,
  workspace: string,
): CompiledSql {
  return toPgPlaceholders(
    compileEntityListWhere({
      workspace,
      filter: query.filter,
      cursor: query.cursor,
      idColumn: 'document_id',
    }),
  );
}

export function compileTextSearchWhere(
  query: GraphStorageTextSearchQuery,
  workspace: string,
): CompiledSql {
  const parts: CompiledSql[] = [
    { sql: 'n.workspace = ?', params: [workspace] },
    {
      sql: "n.search_vector @@ plainto_tsquery('simple', ?)",
      params: [query.query],
    },
  ];
  if (query.types !== undefined) {
    parts.push(compileIdList('n.type', query.types));
  }
  if (query.cursor !== undefined) {
    parts.push({ sql: 'n.id COLLATE "C" > ?', params: [query.cursor] });
  }
  return toPgPlaceholders(combineClauses('AND', parts, 'TRUE'));
}

export function compileRecursiveTraversalSql(
  query: GraphStorageTraversalQuery,
  workspace: string,
  tables: PostgresTableNames,
): CompiledSql {
  const direction = resolveDirection(query.direction, 'out');
  const startIds = [...query.startNodeIds];
  const hasEdgeTypes = query.edgeTypes === undefined ? 0 : 1;
  const edgeTypes = [...(query.edgeTypes ?? [])];
  const directionSql = `(
      (? = 'out' AND (
        (e.directed IS TRUE AND e.source = walk.node_id) OR
        (e.directed IS FALSE AND (e.source = walk.node_id OR e.target = walk.node_id))
      ))
      OR (? = 'in' AND (
        (e.directed IS TRUE AND e.target = walk.node_id) OR
        (e.directed IS FALSE AND (e.source = walk.node_id OR e.target = walk.node_id))
      ))
      OR (? = 'both' AND (e.source = walk.node_id OR e.target = walk.node_id))
    )`;
  const typeSql = '(? = 0 OR e.type = ANY(?::text[]))';
  if (query.maxDepth === undefined) {
    return toPgPlaceholders({
      sql: `WITH RECURSIVE walk(node_id) AS (
  SELECT n.id
  FROM ${tables.nodes} n
  WHERE n.workspace = ?
    AND n.id = ANY(?::text[])
  UNION
  SELECT CASE WHEN e.source = walk.node_id THEN e.target ELSE e.source END
  FROM walk
  INNER JOIN ${tables.edges} e
    ON e.workspace = ?
   AND ${directionSql}
   AND ${typeSql}
)
SELECT node_id FROM walk`,
      params: [
        workspace,
        startIds,
        workspace,
        direction,
        direction,
        direction,
        hasEdgeTypes,
        edgeTypes,
      ],
    });
  }
  return toPgPlaceholders({
    sql: `WITH RECURSIVE walk(node_id, depth) AS (
  SELECT n.id, 0
  FROM ${tables.nodes} n
  WHERE n.workspace = ?
    AND n.id = ANY(?::text[])
  UNION ALL
  SELECT CASE WHEN e.source = walk.node_id THEN e.target ELSE e.source END,
         walk.depth + 1
  FROM walk
  INNER JOIN ${tables.edges} e
    ON e.workspace = ?
   AND ${directionSql}
   AND ${typeSql}
  WHERE walk.depth < ?
)
SELECT node_id, MIN(depth) AS depth FROM walk GROUP BY node_id`,
    params: [
      workspace,
      startIds,
      workspace,
      direction,
      direction,
      direction,
      hasEdgeTypes,
      edgeTypes,
      query.maxDepth,
    ],
  });
}

export function compileNeighborEdgesWhere(
  workspace: string,
  nodeIds: readonly string[],
  direction: GraphStorageNeighborDirection,
  edgeTypes: readonly string[] | undefined,
): CompiledSql {
  const ids = [...nodeIds];
  const hasEdgeTypes = edgeTypes === undefined ? 0 : 1;
  const sql = `workspace = ?
  AND (
    (? = 'out' AND (
      (directed IS TRUE AND source = ANY(?::text[])) OR
      (directed IS FALSE AND (
        source = ANY(?::text[]) OR
        target = ANY(?::text[])
      ))
    ))
    OR (? = 'in' AND (
      (directed IS TRUE AND target = ANY(?::text[])) OR
      (directed IS FALSE AND (
        source = ANY(?::text[]) OR
        target = ANY(?::text[])
      ))
    ))
    OR (? = 'both' AND (
      source = ANY(?::text[]) OR
      target = ANY(?::text[])
    ))
  )
  AND (? = 0 OR type = ANY(?::text[]))`;
  return toPgPlaceholders({
    sql,
    params: [
      workspace,
      direction,
      ids,
      ids,
      ids,
      direction,
      ids,
      ids,
      ids,
      direction,
      ids,
      ids,
      hasEdgeTypes,
      [...(edgeTypes ?? [])],
    ],
  });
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

function compileFilter(filter: GraphStorageFilter): CompiledSql {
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
        filter.filters.map((child) => compileFilter(child)),
        'TRUE',
      );
    case 'or':
      return combineClauses(
        'OR',
        filter.filters.map((child) => compileFilter(child)),
        'FALSE',
      );
    case 'not': {
      const inner = compileFilter(filter.filter);
      return { sql: `NOT (${inner.sql})`, params: inner.params };
    }
    default: {
      const exhaustive: never = filter;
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
    parts.push(compileFilter(input.filter));
  }
  if (input.cursor !== undefined) {
    parts.push({
      sql: `${input.idColumn} COLLATE "C" > ?`,
      params: [input.cursor],
    });
  }
  return combineClauses('AND', parts, 'TRUE');
}

function compileIdList(column: string, ids: readonly string[]): CompiledSql {
  if (ids.length === 0) {
    return { sql: 'FALSE', params: [] };
  }
  return {
    sql: `${column} = ANY(?::text[])`,
    params: [[...ids]],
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
      return { sql: 'FALSE', params: [] };
    }
    return { sql: 'content = ?', params: [value] };
  }
  const json = jsonField(field);
  if (value === null) {
    return { sql: `${json.typeSql} = 'null'`, params: [json.path] };
  }
  if (typeof value === 'boolean') {
    return {
      sql: `${json.extractJson} = to_jsonb(?::boolean)`,
      params: [json.path, value],
    };
  }
  if (typeof value === 'number') {
    return {
      sql: `(${json.typeSql} = 'number' AND (${json.extractText})::float8 = ?)`,
      params: [json.path, json.path, value],
    };
  }
  return {
    sql: `(${json.typeSql} = 'string' AND ${json.extractText} = ?)`,
    params: [json.path, json.path, value],
  };
}

function compileIn(
  field: GraphStorageFieldRef,
  values: readonly GraphStorageFilterScalar[],
): CompiledSql {
  if (values.length === 0) {
    return { sql: 'FALSE', params: [] };
  }
  return combineClauses(
    'OR',
    values.map((value) => compileRawEquality(field, value)),
    'FALSE',
  );
}

function compileNumericComparison(
  field: GraphStorageFieldRef,
  operator: '>' | '>=' | '<' | '<=',
  value: number,
): CompiledSql {
  if (field.scope === 'content') {
    return { sql: 'FALSE', params: [] };
  }
  const json = jsonField(field);
  return {
    sql: `(${json.typeSql} = 'number' AND (${json.extractText})::float8 ${operator} ?)`,
    params: [json.path, json.path, value],
  };
}

function compileExists(field: GraphStorageFieldRef): CompiledSql {
  if (field.scope === 'content') {
    return { sql: 'content IS NOT NULL', params: [] };
  }
  const json = jsonField(field);
  return { sql: `${json.extractJson} IS NOT NULL`, params: [json.path] };
}

function jsonField(field: GraphStorageFieldRef): {
  readonly extractText: string;
  readonly extractJson: string;
  readonly typeSql: string;
  readonly path: readonly string[];
} {
  const column = jsonColumn(field.scope);
  const path = toJsonbPath(field.path);
  return {
    extractText: `(${column} #>> ?::text[])`,
    extractJson: `(${column} #> ?::text[])`,
    typeSql: `jsonb_typeof(${column} #> ?::text[])`,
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
