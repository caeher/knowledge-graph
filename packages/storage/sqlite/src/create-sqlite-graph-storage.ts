import {
  KnowledgeGraphConfigurationError,
  assertGraphStorageFullTextCapability,
  assertGraphStorageTransactionCapability,
  throwGraphStorageUnsupportedCapability,
  type GraphDocumentMetadata,
  type GraphDocumentMetadataInput,
  type GraphStorageBeginTransactionOptions,
  type GraphStorageCommunityRecord,
  type GraphStorageDeleteNodesOptions,
  type GraphStorageListCommunitiesQuery,
  type GraphStorageListDocumentsQuery,
  type GraphStorageListEdgesQuery,
  type GraphStorageListNodesQuery,
  type GraphStorageMetrics,
  type GraphStorageNeighborDirection,
  type GraphStorageNeighborsQuery,
  type GraphStorageNeighborsResult,
  type GraphStoragePage,
  type GraphStorageProvider,
  type GraphStorageTextSearchQuery,
  type GraphStorageTransaction,
  type GraphStorageTraversalQuery,
  type GraphStorageTraversalStep,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import {
  normalizeCommunityInput,
  normalizeEdgeInput,
  normalizeGraphMetadataInput,
  normalizeNodeInput,
  type CommunityInput,
  type EdgeInput,
  type GraphEdge,
  type GraphMetadata,
  type GraphMetadataInput,
  type GraphNode,
  type NodeInput,
} from '@caeher/knowledge-graph-graph-model';
import type { DatabaseSync } from 'node:sqlite';

import {
  compileListCommunitiesWhere,
  compileListDocumentsWhere,
  compileListEdgesWhere,
  compileListNodesWhere,
  compileNeighborEdgesWhere,
  compileRecursiveTraversalSql,
  compileTextSearchWhere,
  jsonArrayParam,
  resolveDirection,
} from './compile-sql.js';
import {
  decodeCommunity,
  decodeDocument,
  decodeEdge,
  decodeGraphMetadata,
  decodeNode,
  encodeJson,
} from './records.js';
import {
  CURRENT_SQLITE_SCHEMA_VERSION,
  migrateSqliteSchema,
} from './schema.js';
import {
  isMemorySqlitePath,
  openSqliteDatabase,
  readPragma,
} from './sqlite-database.js';
import { throwIfAborted } from './throw-if-aborted.js';

export interface SqliteGraphStorageOptions {
  readonly path?: string | undefined;
  readonly name?: string | undefined;
  readonly capabilities?: GraphStorageProvider['capabilities'] | undefined;
  readonly busyTimeoutMs?: number | undefined;
  readonly wal?: boolean | undefined;
}

const FILE_CAPABILITIES: GraphStorageProvider['capabilities'] = [
  'transactions',
  'native-traversal',
  'full-text-search',
  'durable',
  'strong-consistency',
  'cascade-delete',
];

const MEMORY_CAPABILITIES: GraphStorageProvider['capabilities'] = [
  'transactions',
  'native-traversal',
  'full-text-search',
  'strong-consistency',
  'cascade-delete',
];

interface OpenSqliteGraphStorage {
  readonly db: DatabaseSync;
  readonly path: string;
  readonly busyTimeoutMs: number;
  readonly walEnabled: boolean;
}

export function createSqliteGraphStorage(
  options: SqliteGraphStorageOptions = {},
): GraphStorageProvider {
  const path = options.path ?? ':memory:';
  const busyTimeoutMs = options.busyTimeoutMs ?? 5_000;
  const wal = options.wal ?? !isMemorySqlitePath(path);
  const opened: OpenSqliteGraphStorage = {
    db: openSqliteDatabase({ path, busyTimeoutMs, wal }),
    path,
    busyTimeoutMs,
    walEnabled: wal && !isMemorySqlitePath(path),
  };
  migrateSqliteSchema(opened.db);
  let closed = false;
  let activeTransaction = false;

  const provider: GraphStorageProvider = {
    name: options.name ?? 'sqlite-graph-storage',
    version: '0.0.0',
    kind: 'graph-storage',
    capabilities: options.capabilities ?? defaultCapabilities(path),
    execution: 'local',

    async initialize(): Promise<void> {
      assertOpen();
    },

    async healthCheck() {
      assertOpen();
      opened.db.prepare('SELECT 1 AS ok').get();
      return { ok: true };
    },

    async dispose(): Promise<void> {
      if (closed) {
        return;
      }
      if (activeTransaction) {
        opened.db.exec('ROLLBACK');
        activeTransaction = false;
      }
      opened.db.close();
      closed = true;
    },

    async upsertGraphMetadata(
      metadata: GraphMetadataInput,
      ctx: ProcessingContext,
    ): Promise<void> {
      throwIfAborted(ctx.signal);
      const normalized = normalizeGraphMetadataInput(metadata);
      runInWrite(() => {
        opened.db
          .prepare(
            `INSERT INTO graph_metadata (
              workspace, schema_version, title, description, created_at, updated_at, properties
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (workspace) DO UPDATE SET
              schema_version = excluded.schema_version,
              title = excluded.title,
              description = excluded.description,
              created_at = excluded.created_at,
              updated_at = excluded.updated_at,
              properties = excluded.properties`,
          )
          .run(
            workspaceKey(ctx),
            normalized.schemaVersion,
            normalized.title ?? null,
            normalized.description ?? null,
            normalized.createdAt,
            normalized.updatedAt,
            encodeJson(normalized.properties),
          );
      });
    },

    async getGraphMetadata(
      ctx: ProcessingContext,
    ): Promise<GraphMetadata | null> {
      throwIfAborted(ctx.signal);
      const row = opened.db
        .prepare('SELECT * FROM graph_metadata WHERE workspace = ?')
        .get(workspaceKey(ctx));
      return row === undefined ? null : decodeGraphMetadata(row);
    },

    async upsertNodes(
      nodes: readonly NodeInput[],
      ctx: ProcessingContext,
    ): Promise<void> {
      throwIfAborted(ctx.signal);
      const normalized = nodes.map((input) => normalizeNodeInput(input));
      runInWrite(() => {
        const stmt = opened.db.prepare(
          `INSERT INTO nodes (
            workspace, id, type, label, aliases, content, weight,
            properties, metadata, provenance, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT (workspace, id) DO UPDATE SET
            type = excluded.type,
            label = excluded.label,
            aliases = excluded.aliases,
            content = excluded.content,
            weight = excluded.weight,
            properties = excluded.properties,
            metadata = excluded.metadata,
            provenance = excluded.provenance,
            created_at = excluded.created_at,
            updated_at = excluded.updated_at`,
        );
        const workspace = workspaceKey(ctx);
        for (const node of normalized) {
          stmt.run(
            workspace,
            node.id,
            node.type,
            node.label,
            encodeJson(node.aliases),
            node.content ?? null,
            node.weight,
            encodeJson(node.properties),
            encodeJson(node.metadata),
            encodeJson(node.provenance),
            node.createdAt,
            node.updatedAt,
          );
        }
      });
    },

    async getNodes(
      ids: readonly string[],
      ctx: ProcessingContext,
    ): Promise<readonly (GraphNode | undefined)[]> {
      throwIfAborted(ctx.signal);
      return loadByIds(
        'SELECT * FROM nodes WHERE workspace = ? AND id IN (SELECT value FROM json_each(?))',
        workspaceKey(ctx),
        ids,
        decodeNode,
      );
    },

    async deleteNodes(
      ids: readonly string[],
      options: GraphStorageDeleteNodesOptions | undefined,
      ctx: ProcessingContext,
    ): Promise<void> {
      throwIfAborted(ctx.signal);
      const cascade =
        options?.cascade === true ||
        (options?.cascade !== false &&
          provider.capabilities.includes('cascade-delete'));
      runInWrite(() => {
        const workspace = workspaceKey(ctx);
        if (cascade && ids.length > 0) {
          opened.db
            .prepare(
              `DELETE FROM edges
               WHERE workspace = ?
                 AND (
                   source IN (SELECT value FROM json_each(?)) OR
                   target IN (SELECT value FROM json_each(?))
                 )`,
            )
            .run(workspace, jsonArrayParam(ids), jsonArrayParam(ids));
        }
        if (ids.length > 0) {
          opened.db
            .prepare(
              'DELETE FROM nodes WHERE workspace = ? AND id IN (SELECT value FROM json_each(?))',
            )
            .run(workspace, jsonArrayParam(ids));
        }
      });
    },

    async countNodes(
      query: GraphStorageListNodesQuery | undefined,
      ctx: ProcessingContext,
    ): Promise<number> {
      throwIfAborted(ctx.signal);
      const resolved = query ?? { limit: Number.MAX_SAFE_INTEGER };
      const where = compileListNodesWhere(
        { ...resolved, cursor: undefined },
        workspaceKey(ctx),
      );
      return countFrom('nodes', where);
    },

    async listNodes(
      query: GraphStorageListNodesQuery,
      ctx: ProcessingContext,
    ): Promise<GraphStoragePage<GraphNode>> {
      throwIfAborted(ctx.signal);
      return pageRows(
        'nodes',
        'id',
        compileListNodesWhere(query, workspaceKey(ctx)),
        query.limit,
        decodeNode,
      );
    },

    async *iterateNodes(
      query: GraphStorageListNodesQuery,
      ctx: ProcessingContext,
    ): AsyncIterable<GraphNode> {
      yield* iteratePages((cursor) =>
        provider.listNodes({ ...query, cursor }, ctx),
      );
    },

    async upsertEdges(
      edges: readonly EdgeInput[],
      ctx: ProcessingContext,
    ): Promise<void> {
      throwIfAborted(ctx.signal);
      const normalized = edges.map((input) => normalizeEdgeInput(input));
      runInWrite(() => {
        const stmt = opened.db.prepare(
          `INSERT INTO edges (
            workspace, id, source, target, type, directed, weight, confidence,
            properties, metadata, provenance, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT (workspace, id) DO UPDATE SET
            source = excluded.source,
            target = excluded.target,
            type = excluded.type,
            directed = excluded.directed,
            weight = excluded.weight,
            confidence = excluded.confidence,
            properties = excluded.properties,
            metadata = excluded.metadata,
            provenance = excluded.provenance,
            created_at = excluded.created_at,
            updated_at = excluded.updated_at`,
        );
        const workspace = workspaceKey(ctx);
        for (const edge of normalized) {
          stmt.run(
            workspace,
            edge.id,
            edge.source,
            edge.target,
            edge.type,
            edge.directed ? 1 : 0,
            edge.weight,
            edge.confidence,
            encodeJson(edge.properties),
            encodeJson(edge.metadata),
            encodeJson(edge.provenance),
            edge.createdAt,
            edge.updatedAt,
          );
        }
      });
    },

    async getEdges(
      ids: readonly string[],
      ctx: ProcessingContext,
    ): Promise<readonly (GraphEdge | undefined)[]> {
      throwIfAborted(ctx.signal);
      return loadByIds(
        'SELECT * FROM edges WHERE workspace = ? AND id IN (SELECT value FROM json_each(?))',
        workspaceKey(ctx),
        ids,
        decodeEdge,
      );
    },

    async deleteEdges(
      ids: readonly string[],
      ctx: ProcessingContext,
    ): Promise<void> {
      throwIfAborted(ctx.signal);
      if (ids.length === 0) {
        return;
      }
      runInWrite(() => {
        opened.db
          .prepare(
            'DELETE FROM edges WHERE workspace = ? AND id IN (SELECT value FROM json_each(?))',
          )
          .run(workspaceKey(ctx), jsonArrayParam(ids));
      });
    },

    async countEdges(
      query: GraphStorageListEdgesQuery | undefined,
      ctx: ProcessingContext,
    ): Promise<number> {
      throwIfAborted(ctx.signal);
      const resolved = query ?? { limit: Number.MAX_SAFE_INTEGER };
      const where = compileListEdgesWhere(
        { ...resolved, cursor: undefined },
        workspaceKey(ctx),
      );
      return countFrom('edges', where);
    },

    async listEdges(
      query: GraphStorageListEdgesQuery,
      ctx: ProcessingContext,
    ): Promise<GraphStoragePage<GraphEdge>> {
      throwIfAborted(ctx.signal);
      return pageRows(
        'edges',
        'id',
        compileListEdgesWhere(query, workspaceKey(ctx)),
        query.limit,
        decodeEdge,
      );
    },

    async *iterateEdges(
      query: GraphStorageListEdgesQuery,
      ctx: ProcessingContext,
    ): AsyncIterable<GraphEdge> {
      yield* iteratePages((cursor) =>
        provider.listEdges({ ...query, cursor }, ctx),
      );
    },

    async getNeighbors(
      query: GraphStorageNeighborsQuery,
      ctx: ProcessingContext,
    ): Promise<GraphStorageNeighborsResult> {
      throwIfAborted(ctx.signal);
      const direction = resolveDirection(query.direction, 'both');
      const edges = loadNeighborEdges(
        workspaceKey(ctx),
        query.nodeIds,
        direction,
        query.edgeTypes,
      );
      if (query.includeNodes !== true) {
        return { edges };
      }
      const nodeIds = new Set<string>();
      for (const edge of edges) {
        nodeIds.add(edge.source);
        nodeIds.add(edge.target);
      }
      const nodes = (await provider.getNodes([...nodeIds].sort(), ctx)).filter(
        (node): node is GraphNode => node !== undefined,
      );
      return { edges, nodes };
    },

    async *traverse(
      query: GraphStorageTraversalQuery,
      ctx: ProcessingContext,
    ): AsyncIterable<GraphStorageTraversalStep> {
      if (!provider.capabilities.includes('native-traversal')) {
        throwGraphStorageUnsupportedCapability(provider, 'native-traversal');
      }
      throwIfAborted(ctx.signal);
      const workspace = workspaceKey(ctx);
      const compiled = compileRecursiveTraversalSql(query, workspace);
      opened.db.prepare(compiled.sql).all(...compiled.params);
      const direction = resolveDirection(query.direction, 'out');
      const maxDepth = query.maxDepth ?? Number.MAX_SAFE_INTEGER;
      const maxSteps = query.maxSteps ?? Number.MAX_SAFE_INTEGER;
      const visitedNodes = new Set<string>();
      const visitedEdges = new Set<string>();
      const queue: Array<{ nodeId: string; depth: number }> = [];
      for (const nodeId of query.startNodeIds) {
        queue.push({ nodeId, depth: 0 });
      }
      let steps = 0;
      while (queue.length > 0 && steps < maxSteps) {
        throwIfAborted(ctx.signal);
        const current = queue.shift();
        if (current === undefined) {
          break;
        }
        if (!visitedNodes.has(current.nodeId) && current.depth <= maxDepth) {
          visitedNodes.add(current.nodeId);
          const [node] = await provider.getNodes([current.nodeId], ctx);
          if (node !== undefined) {
            yield { kind: 'node', node, depth: current.depth };
            steps += 1;
          }
        }
        if (current.depth >= maxDepth || steps >= maxSteps) {
          continue;
        }
        const neighbors = loadNeighborEdges(
          workspace,
          [current.nodeId],
          direction,
          query.edgeTypes,
        ).sort((left, right) => (left.id < right.id ? -1 : 1));
        for (const edge of neighbors) {
          if (visitedEdges.has(edge.id) || !edgeTouches(edge, current.nodeId)) {
            continue;
          }
          if (steps >= maxSteps) {
            return;
          }
          visitedEdges.add(edge.id);
          yield { kind: 'edge', edge, depth: current.depth + 1 };
          steps += 1;
          const nextNodeId =
            edge.source === current.nodeId ? edge.target : edge.source;
          queue.push({ nodeId: nextNodeId, depth: current.depth + 1 });
        }
      }
    },

    async upsertCommunities(
      communities: readonly CommunityInput[],
      ctx: ProcessingContext,
    ): Promise<void> {
      throwIfAborted(ctx.signal);
      const normalized = communities.map((input) =>
        normalizeCommunityInput(input),
      );
      runInWrite(() => {
        const stmt = opened.db.prepare(
          `INSERT INTO communities (
            workspace, id, label, member_node_ids, properties, metadata
          ) VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT (workspace, id) DO UPDATE SET
            label = excluded.label,
            member_node_ids = excluded.member_node_ids,
            properties = excluded.properties,
            metadata = excluded.metadata`,
        );
        const workspace = workspaceKey(ctx);
        for (const community of normalized) {
          stmt.run(
            workspace,
            community.id,
            community.label ?? null,
            encodeJson(community.memberNodeIds),
            encodeJson(community.properties),
            encodeJson(community.metadata),
          );
        }
      });
    },

    async getCommunities(
      ids: readonly string[],
      ctx: ProcessingContext,
    ): Promise<readonly (GraphStorageCommunityRecord | undefined)[]> {
      throwIfAborted(ctx.signal);
      return loadByIds(
        'SELECT * FROM communities WHERE workspace = ? AND id IN (SELECT value FROM json_each(?))',
        workspaceKey(ctx),
        ids,
        decodeCommunity,
      );
    },

    async deleteCommunities(
      ids: readonly string[],
      ctx: ProcessingContext,
    ): Promise<void> {
      throwIfAborted(ctx.signal);
      if (ids.length === 0) {
        return;
      }
      runInWrite(() => {
        opened.db
          .prepare(
            'DELETE FROM communities WHERE workspace = ? AND id IN (SELECT value FROM json_each(?))',
          )
          .run(workspaceKey(ctx), jsonArrayParam(ids));
      });
    },

    async listCommunities(
      query: GraphStorageListCommunitiesQuery,
      ctx: ProcessingContext,
    ): Promise<GraphStoragePage<GraphStorageCommunityRecord>> {
      throwIfAborted(ctx.signal);
      return pageRows(
        'communities',
        'id',
        compileListCommunitiesWhere(query, workspaceKey(ctx)),
        query.limit,
        decodeCommunity,
      );
    },

    async upsertDocumentMetadata(
      records: readonly GraphDocumentMetadataInput[],
      ctx: ProcessingContext,
    ): Promise<void> {
      throwIfAborted(ctx.signal);
      const now = new Date().toISOString();
      runInWrite(() => {
        const workspace = workspaceKey(ctx);
        const select = opened.db.prepare(
          'SELECT * FROM documents WHERE workspace = ? AND document_id = ?',
        );
        const upsert = opened.db.prepare(
          `INSERT INTO documents (
            workspace, document_id, title, mime_type, byte_length, checksum,
            properties, metadata, ingested_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT (workspace, document_id) DO UPDATE SET
            title = excluded.title,
            mime_type = excluded.mime_type,
            byte_length = excluded.byte_length,
            checksum = excluded.checksum,
            properties = excluded.properties,
            metadata = excluded.metadata,
            ingested_at = excluded.ingested_at,
            updated_at = excluded.updated_at`,
        );
        for (const record of records) {
          const previousRow = select.get(workspace, record.documentId);
          const previous =
            previousRow === undefined ? undefined : decodeDocument(previousRow);
          const ingestedAt = record.ingestedAt ?? previous?.ingestedAt ?? now;
          const updatedAt =
            record.updatedAt ?? (previous === undefined ? ingestedAt : now);
          upsert.run(
            workspace,
            record.documentId,
            record.title ?? null,
            record.mimeType ?? null,
            record.byteLength ?? null,
            record.checksum ?? null,
            encodeJson(record.properties ?? {}),
            encodeJson(record.metadata ?? {}),
            ingestedAt,
            updatedAt,
          );
        }
      });
    },

    async getDocumentMetadata(
      documentIds: readonly string[],
      ctx: ProcessingContext,
    ): Promise<readonly (GraphDocumentMetadata | undefined)[]> {
      throwIfAborted(ctx.signal);
      return loadByIds(
        'SELECT * FROM documents WHERE workspace = ? AND document_id IN (SELECT value FROM json_each(?))',
        workspaceKey(ctx),
        documentIds,
        decodeDocument,
        'document_id',
      );
    },

    async listDocumentMetadata(
      query: GraphStorageListDocumentsQuery,
      ctx: ProcessingContext,
    ): Promise<GraphStoragePage<GraphDocumentMetadata>> {
      throwIfAborted(ctx.signal);
      return pageRows(
        'documents',
        'document_id',
        compileListDocumentsWhere(query, workspaceKey(ctx)),
        query.limit,
        decodeDocument,
      );
    },

    async getMetrics(ctx: ProcessingContext): Promise<GraphStorageMetrics> {
      throwIfAborted(ctx.signal);
      const workspace = workspaceKey(ctx);
      const row = opened.db
        .prepare(
          `SELECT
            (SELECT COUNT(*) FROM nodes WHERE workspace = ?) AS node_count,
            (SELECT COUNT(*) FROM edges WHERE workspace = ?) AS edge_count,
            (SELECT COUNT(*) FROM communities WHERE workspace = ?) AS community_count,
            (SELECT COUNT(*) FROM documents WHERE workspace = ?) AS document_count`,
        )
        .get(workspace, workspace, workspace, workspace);
      return {
        nodeCount: numberFrom(row, 'node_count'),
        edgeCount: numberFrom(row, 'edge_count'),
        communityCount: numberFrom(row, 'community_count'),
        documentCount: numberFrom(row, 'document_count'),
        collectedAt: new Date().toISOString(),
      };
    },

    async beginTransaction(
      _options: GraphStorageBeginTransactionOptions | undefined,
      ctx: ProcessingContext,
    ): Promise<GraphStorageTransaction> {
      throwIfAborted(ctx.signal);
      assertGraphStorageTransactionCapability(provider);
      assertOpen();
      if (activeTransaction) {
        throw new KnowledgeGraphConfigurationError(
          'A SQLite graph storage transaction is already open.',
        );
      }
      opened.db.exec('BEGIN IMMEDIATE');
      activeTransaction = true;
      const tx: GraphStorageTransaction = {
        commit: async () => {
          if (!activeTransaction) {
            return;
          }
          opened.db.exec('COMMIT');
          activeTransaction = false;
        },
        rollback: async () => {
          if (!activeTransaction) {
            return;
          }
          opened.db.exec('ROLLBACK');
          activeTransaction = false;
        },
      };
      return tx;
    },

    async searchText(
      query: GraphStorageTextSearchQuery,
      ctx: ProcessingContext,
    ): Promise<GraphStoragePage<GraphNode>> {
      throwIfAborted(ctx.signal);
      assertGraphStorageFullTextCapability(provider);
      if (query.query.trim().length === 0) {
        return { items: [] };
      }
      const where = compileTextSearchWhere(query, workspaceKey(ctx));
      const rows = opened.db
        .prepare(
          `SELECT n.*
           FROM nodes_fts
           JOIN nodes n
             ON n.workspace = nodes_fts.workspace AND n.id = nodes_fts.id
           WHERE ${where.sql}
           ORDER BY n.id
           LIMIT ?`,
        )
        .all(...where.params, query.limit);
      return pageFromRows(rows, query.limit, decodeNode, 'id');
    },
  };

  Object.defineProperty(provider, 'sqliteDiagnostics', {
    enumerable: false,
    value: () => ({
      path: opened.path,
      schemaVersion: CURRENT_SQLITE_SCHEMA_VERSION,
      journalMode: readPragma(opened.db, 'journal_mode'),
      busyTimeout: readPragma(opened.db, 'busy_timeout'),
      walEnabled: opened.walEnabled,
    }),
  });

  return provider;

  function assertOpen(): void {
    if (closed) {
      throw new KnowledgeGraphConfigurationError(
        'SQLite graph storage is closed.',
      );
    }
  }

  function runInWrite(work: () => void): void {
    assertOpen();
    if (activeTransaction) {
      work();
      return;
    }
    opened.db.exec('BEGIN IMMEDIATE');
    try {
      work();
      opened.db.exec('COMMIT');
    } catch (error) {
      opened.db.exec('ROLLBACK');
      throw error;
    }
  }

  function countFrom(
    table: 'nodes' | 'edges' | 'communities' | 'documents',
    where: { readonly sql: string; readonly params: readonly unknown[] },
  ): number {
    const row = opened.db
      .prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE ${where.sql}`)
      .get(...where.params);
    return numberFrom(row, 'count');
  }

  function pageRows<T>(
    table: 'nodes' | 'edges' | 'communities' | 'documents',
    idColumn: 'id' | 'document_id',
    where: { readonly sql: string; readonly params: readonly unknown[] },
    limit: number,
    decode: (row: Record<string, unknown>) => T,
  ): GraphStoragePage<T> {
    const rows = opened.db
      .prepare(
        `SELECT * FROM ${table} WHERE ${where.sql} ORDER BY ${idColumn} LIMIT ?`,
      )
      .all(...where.params, limit);
    return pageFromRows(rows, limit, decode, idColumn);
  }

  function loadNeighborEdges(
    workspace: string,
    nodeIds: readonly string[],
    direction: GraphStorageNeighborDirection,
    edgeTypes: readonly string[] | undefined,
  ): GraphEdge[] {
    if (nodeIds.length === 0) {
      return [];
    }
    const where = compileNeighborEdgesWhere(
      workspace,
      nodeIds,
      direction,
      edgeTypes,
    );
    return opened.db
      .prepare(`SELECT * FROM edges WHERE ${where.sql}`)
      .all(...where.params)
      .map(decodeEdge);
  }

  function loadByIds<T>(
    sql: string,
    workspace: string,
    ids: readonly string[],
    decode: (row: Record<string, unknown>) => T,
    idColumn: 'id' | 'document_id' = 'id',
  ): readonly (T | undefined)[] {
    if (ids.length === 0) {
      return [];
    }
    const rows = opened.db.prepare(sql).all(workspace, jsonArrayParam(ids));
    const byId = new Map<string, T>();
    for (const row of rows) {
      const id = row[idColumn];
      if (typeof id === 'string') {
        byId.set(id, decode(row));
      }
    }
    return ids.map((id) => byId.get(id));
  }
}

export function inspectSqliteGraphStorage(provider: GraphStorageProvider): {
  readonly path: string;
  readonly schemaVersion: number;
  readonly journalMode: string | number | undefined;
  readonly busyTimeout: string | number | undefined;
  readonly walEnabled: boolean;
} {
  const diagnostics = (
    provider as GraphStorageProvider & {
      sqliteDiagnostics?: () => {
        readonly path: string;
        readonly schemaVersion: number;
        readonly journalMode: string | number | undefined;
        readonly busyTimeout: string | number | undefined;
        readonly walEnabled: boolean;
      };
    }
  ).sqliteDiagnostics;
  if (diagnostics === undefined) {
    throw new KnowledgeGraphConfigurationError(
      'Provider is not a SQLite graph storage instance.',
    );
  }
  return diagnostics();
}

function defaultCapabilities(
  path: string,
): GraphStorageProvider['capabilities'] {
  return isMemorySqlitePath(path) ? MEMORY_CAPABILITIES : FILE_CAPABILITIES;
}

function workspaceKey(ctx: ProcessingContext): string {
  return ctx.workspace.root;
}

function numberFrom(
  row: Record<string, unknown> | undefined,
  key: string,
): number {
  const value = row?.[key];
  return typeof value === 'number' ? value : 0;
}

function pageFromRows<T>(
  rows: readonly Record<string, unknown>[],
  limit: number,
  decode: (row: Record<string, unknown>) => T,
  idColumn: 'id' | 'document_id',
): GraphStoragePage<T> {
  const items = rows.map(decode);
  const last = rows.at(-1);
  const lastId = last?.[idColumn];
  if (rows.length === limit && typeof lastId === 'string') {
    return { items, nextCursor: lastId };
  }
  return { items };
}

async function* iteratePages<T>(
  list: (cursor: string | undefined) => Promise<GraphStoragePage<T>>,
): AsyncIterable<T> {
  let cursor: string | undefined;
  for (;;) {
    const page = await list(cursor);
    for (const item of page.items) {
      yield item;
    }
    if (page.nextCursor === undefined) {
      return;
    }
    cursor = page.nextCursor;
  }
}

function edgeTouches(edge: GraphEdge, nodeId: string): boolean {
  return edge.source === nodeId || edge.target === nodeId;
}
