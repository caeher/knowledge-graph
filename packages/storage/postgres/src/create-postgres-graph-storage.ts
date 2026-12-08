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
  type CommunityInput,
  type EdgeInput,
  type GraphEdge,
  type GraphMetadata,
  type GraphMetadataInput,
  type GraphNode,
  type NodeInput,
  normalizeNodeInput,
} from '@caeher/knowledge-graph-graph-model';
import { Pool, type PoolClient, type PoolConfig } from 'pg';

import {
  compileListCommunitiesWhere,
  compileListDocumentsWhere,
  compileListEdgesWhere,
  compileListNodesWhere,
  compileNeighborEdgesWhere,
  compileRecursiveTraversalSql,
  compileTextSearchWhere,
  qualifyTables,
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
import { resolvePostgresSchema } from './quote-ident.js';
import { migratePostgresSchema } from './schema.js';
import { throwIfAborted } from './throw-if-aborted.js';

export interface PostgresGraphStorageOptions {
  /** Solo para escrituras acumulativas: fusiona evidencia en vez de sustituirla. */
  readonly mergeProvenanceOnUpsert?: boolean | undefined;
  readonly connectionString?: string | undefined;
  readonly pool?: Pool | undefined;
  readonly poolConfig?: PoolConfig | undefined;
  readonly schema?: string | undefined;
  readonly name?: string | undefined;
  readonly capabilities?: GraphStorageProvider['capabilities'] | undefined;
}

const POSTGRES_CAPABILITIES: GraphStorageProvider['capabilities'] = [
  'transactions',
  'native-traversal',
  'full-text-search',
  'durable',
  'strong-consistency',
  'cascade-delete',
];

export interface PostgresGraphStorageDiagnostics {
  readonly schema: string;
  readonly ownsPool: boolean;
  readonly closed: boolean;
}

export function createPostgresGraphStorage(
  options: PostgresGraphStorageOptions = {},
): GraphStorageProvider {
  const schema = resolvePostgresSchema(options.schema);
  const tables = qualifyTables(schema);
  const ownsPool = options.pool === undefined;
  const pool = options.pool ?? createOwnedPool(options);
  let closed = false;
  let txClient: PoolClient | undefined;
  let migrated: Promise<void> | undefined;

  const provider: GraphStorageProvider = {
    name: options.name ?? 'postgres-graph-storage',
    version: '0.0.0',
    kind: 'graph-storage',
    capabilities: options.capabilities ?? POSTGRES_CAPABILITIES,
    execution: 'remote',

    async initialize(): Promise<void> {
      await ensureReady();
    },

    async healthCheck() {
      await ensureReady();
      await runQuery('SELECT 1 AS ok');
      return { ok: true };
    },

    async dispose(): Promise<void> {
      if (closed) {
        return;
      }
      if (txClient !== undefined) {
        try {
          await txClient.query('ROLLBACK');
        } catch {
          // The connection may already be broken; still release it.
        }
        txClient.release();
        txClient = undefined;
      }
      if (ownsPool) {
        await pool.end();
      }
      closed = true;
    },

    async upsertGraphMetadata(
      metadata: GraphMetadataInput,
      ctx: ProcessingContext,
    ): Promise<void> {
      throwIfAborted(ctx.signal);
      const normalized = normalizeGraphMetadataInput(metadata);
      await withWrite(async (client) => {
        await client.query(
          `INSERT INTO ${tables.graphMetadata} (
            workspace, schema_version, title, description, created_at, updated_at, properties
          ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
          ON CONFLICT (workspace) DO UPDATE SET
            schema_version = EXCLUDED.schema_version,
            title = EXCLUDED.title,
            description = EXCLUDED.description,
            created_at = EXCLUDED.created_at,
            updated_at = EXCLUDED.updated_at,
            properties = EXCLUDED.properties`,
          [
            workspaceKey(ctx),
            normalized.schemaVersion,
            normalized.title ?? null,
            normalized.description ?? null,
            normalized.createdAt,
            normalized.updatedAt,
            encodeJson(normalized.properties),
          ],
        );
      });
    },

    async getGraphMetadata(
      ctx: ProcessingContext,
    ): Promise<GraphMetadata | null> {
      throwIfAborted(ctx.signal);
      const rows = await runQuery(
        `SELECT * FROM ${tables.graphMetadata} WHERE workspace = $1`,
        [workspaceKey(ctx)],
      );
      const row = rows[0];
      return row === undefined ? null : decodeGraphMetadata(row);
    },

    async upsertNodes(
      nodes: readonly NodeInput[],
      ctx: ProcessingContext,
    ): Promise<void> {
      throwIfAborted(ctx.signal);
      const normalized = nodes.map((input) => normalizeNodeInput(input));
      await withWrite(async (client) => {
        for (const node of normalized) {
          await client.query(
            `INSERT INTO ${tables.nodes} (
              workspace, id, type, label, aliases, content, weight,
              properties, metadata, provenance, created_at, updated_at
            ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, $11, $12)
            ON CONFLICT (workspace, id) DO UPDATE SET
              type = EXCLUDED.type,
              label = EXCLUDED.label,
              aliases = EXCLUDED.aliases,
              content = EXCLUDED.content,
              weight = EXCLUDED.weight,
              properties = EXCLUDED.properties,
              metadata = EXCLUDED.metadata,
              provenance = ${options.mergeProvenanceOnUpsert ? `${tables.mergeProvenance}(${tables.nodes}.provenance, EXCLUDED.provenance)` : 'EXCLUDED.provenance'},
              created_at = LEAST(${tables.nodes}.created_at, EXCLUDED.created_at),
              updated_at = GREATEST(${tables.nodes}.updated_at, EXCLUDED.updated_at)`,
            [
              workspaceKey(ctx),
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
            ],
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
        `SELECT * FROM ${tables.nodes} WHERE workspace = $1 AND id = ANY($2::text[])`,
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
      await withWrite(async (client) => {
        const workspace = workspaceKey(ctx);
        if (cascade && ids.length > 0) {
          await client.query(
            `DELETE FROM ${tables.edges}
             WHERE workspace = $1
               AND (source = ANY($2::text[]) OR target = ANY($2::text[]))`,
            [workspace, [...ids]],
          );
        }
        if (ids.length > 0) {
          await client.query(
            `DELETE FROM ${tables.nodes} WHERE workspace = $1 AND id = ANY($2::text[])`,
            [workspace, [...ids]],
          );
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
      return countFrom(tables.nodes, where);
    },

    async listNodes(
      query: GraphStorageListNodesQuery,
      ctx: ProcessingContext,
    ): Promise<GraphStoragePage<GraphNode>> {
      throwIfAborted(ctx.signal);
      return pageRows(
        tables.nodes,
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
      await withWrite(async (client) => {
        for (const edge of normalized) {
          await client.query(
            `INSERT INTO ${tables.edges} (
              workspace, id, source, target, type, directed, weight, confidence,
              properties, metadata, provenance, created_at, updated_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11::jsonb, $12, $13)
            ON CONFLICT (workspace, id) DO UPDATE SET
              source = EXCLUDED.source,
              target = EXCLUDED.target,
              type = EXCLUDED.type,
              directed = EXCLUDED.directed,
              weight = EXCLUDED.weight,
              confidence = EXCLUDED.confidence,
              properties = EXCLUDED.properties,
              metadata = EXCLUDED.metadata,
              provenance = ${options.mergeProvenanceOnUpsert ? `${tables.mergeProvenance}(${tables.edges}.provenance, EXCLUDED.provenance)` : 'EXCLUDED.provenance'},
              created_at = LEAST(${tables.edges}.created_at, EXCLUDED.created_at),
              updated_at = GREATEST(${tables.edges}.updated_at, EXCLUDED.updated_at)`,
            [
              workspaceKey(ctx),
              edge.id,
              edge.source,
              edge.target,
              edge.type,
              edge.directed,
              edge.weight,
              edge.confidence,
              encodeJson(edge.properties),
              encodeJson(edge.metadata),
              encodeJson(edge.provenance),
              edge.createdAt,
              edge.updatedAt,
            ],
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
        `SELECT * FROM ${tables.edges} WHERE workspace = $1 AND id = ANY($2::text[])`,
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
      await withWrite(async (client) => {
        await client.query(
          `DELETE FROM ${tables.edges} WHERE workspace = $1 AND id = ANY($2::text[])`,
          [workspaceKey(ctx), [...ids]],
        );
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
      return countFrom(tables.edges, where);
    },

    async listEdges(
      query: GraphStorageListEdgesQuery,
      ctx: ProcessingContext,
    ): Promise<GraphStoragePage<GraphEdge>> {
      throwIfAborted(ctx.signal);
      return pageRows(
        tables.edges,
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
      const edges = await loadNeighborEdges(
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
      const compiled = compileRecursiveTraversalSql(query, workspace, tables);
      await runQuery(compiled.sql, compiled.params);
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
        const neighbors = (
          await loadNeighborEdges(
            workspace,
            [current.nodeId],
            direction,
            query.edgeTypes,
          )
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
      await withWrite(async (client) => {
        for (const community of normalized) {
          await client.query(
            `INSERT INTO ${tables.communities} (
              workspace, id, label, member_node_ids, properties, metadata
            ) VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb)
            ON CONFLICT (workspace, id) DO UPDATE SET
              label = EXCLUDED.label,
              member_node_ids = EXCLUDED.member_node_ids,
              properties = EXCLUDED.properties,
              metadata = EXCLUDED.metadata`,
            [
              workspaceKey(ctx),
              community.id,
              community.label ?? null,
              encodeJson(community.memberNodeIds),
              encodeJson(community.properties),
              encodeJson(community.metadata),
            ],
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
        `SELECT * FROM ${tables.communities} WHERE workspace = $1 AND id = ANY($2::text[])`,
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
      await withWrite(async (client) => {
        await client.query(
          `DELETE FROM ${tables.communities} WHERE workspace = $1 AND id = ANY($2::text[])`,
          [workspaceKey(ctx), [...ids]],
        );
      });
    },

    async listCommunities(
      query: GraphStorageListCommunitiesQuery,
      ctx: ProcessingContext,
    ): Promise<GraphStoragePage<GraphStorageCommunityRecord>> {
      throwIfAborted(ctx.signal);
      return pageRows(
        tables.communities,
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
      await withWrite(async (client) => {
        const workspace = workspaceKey(ctx);
        for (const record of records) {
          const previousRows = await queryWith(
            client,
            `SELECT * FROM ${tables.documents} WHERE workspace = $1 AND document_id = $2`,
            [workspace, record.documentId],
          );
          const previousRow = previousRows[0];
          const previous =
            previousRow === undefined ? undefined : decodeDocument(previousRow);
          const ingestedAt = record.ingestedAt ?? previous?.ingestedAt ?? now;
          const updatedAt =
            record.updatedAt ?? (previous === undefined ? ingestedAt : now);
          await client.query(
            `INSERT INTO ${tables.documents} (
              workspace, document_id, title, mime_type, byte_length, checksum,
              properties, metadata, ingested_at, updated_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10)
            ON CONFLICT (workspace, document_id) DO UPDATE SET
              title = EXCLUDED.title,
              mime_type = EXCLUDED.mime_type,
              byte_length = EXCLUDED.byte_length,
              checksum = EXCLUDED.checksum,
              properties = EXCLUDED.properties,
              metadata = EXCLUDED.metadata,
              ingested_at = EXCLUDED.ingested_at,
              updated_at = EXCLUDED.updated_at`,
            [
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
            ],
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
        `SELECT * FROM ${tables.documents} WHERE workspace = $1 AND document_id = ANY($2::text[])`,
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
        tables.documents,
        'document_id',
        compileListDocumentsWhere(query, workspaceKey(ctx)),
        query.limit,
        decodeDocument,
      );
    },

    async getMetrics(ctx: ProcessingContext): Promise<GraphStorageMetrics> {
      throwIfAborted(ctx.signal);
      const workspace = workspaceKey(ctx);
      const rows = await runQuery(
        `SELECT
            (SELECT COUNT(*)::int FROM ${tables.nodes} WHERE workspace = $1) AS node_count,
            (SELECT COUNT(*)::int FROM ${tables.edges} WHERE workspace = $1) AS edge_count,
            (SELECT COUNT(*)::int FROM ${tables.communities} WHERE workspace = $1) AS community_count,
            (SELECT COUNT(*)::int FROM ${tables.documents} WHERE workspace = $1) AS document_count`,
        [workspace],
      );
      const row = rows[0];
      return {
        nodeCount: numberFrom(row, 'node_count'),
        edgeCount: numberFrom(row, 'edge_count'),
        communityCount: numberFrom(row, 'community_count'),
        documentCount: numberFrom(row, 'document_count'),
        collectedAt: new Date().toISOString(),
      };
    },

    async beginTransaction(
      options: GraphStorageBeginTransactionOptions | undefined,
      ctx: ProcessingContext,
    ): Promise<GraphStorageTransaction> {
      throwIfAborted(ctx.signal);
      assertGraphStorageTransactionCapability(provider);
      await ensureReady();
      if (txClient !== undefined) {
        throw new KnowledgeGraphConfigurationError(
          'A PostgreSQL graph storage transaction is already open.',
        );
      }
      const client = await pool.connect();
      try {
        await client.query(beginSql(options?.consistency));
      } catch (error) {
        client.release();
        throw error;
      }
      txClient = client;
      const owned = client;
      const tx: GraphStorageTransaction = {
        commit: async () => {
          if (txClient !== owned) {
            return;
          }
          await owned.query('COMMIT');
          owned.release();
          txClient = undefined;
        },
        rollback: async () => {
          if (txClient !== owned) {
            return;
          }
          await owned.query('ROLLBACK');
          owned.release();
          txClient = undefined;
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
      const rows = await runQuery(
        `SELECT n.*
         FROM ${tables.nodes} n
         WHERE ${where.sql}
         ORDER BY n.id COLLATE "C"
         LIMIT $${String(where.params.length + 1)}`,
        [...where.params, query.limit],
      );
      return pageFromRows(rows, query.limit, decodeNode, 'id');
    },
  };

  Object.defineProperty(provider, 'postgresDiagnostics', {
    enumerable: false,
    value: (): PostgresGraphStorageDiagnostics => ({
      schema,
      ownsPool,
      closed,
    }),
  });

  return provider;

  async function ensureReady(): Promise<void> {
    if (closed) {
      throw new KnowledgeGraphConfigurationError(
        'PostgreSQL graph storage is closed.',
      );
    }
    await (migrated ??= migratePostgresSchema(pool, schema));
  }

  async function withWrite<T>(
    work: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    await ensureReady();
    if (txClient !== undefined) {
      return work(txClient);
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Prefer the original write error.
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async function runQuery(
    sql: string,
    params: readonly unknown[] = [],
  ): Promise<Record<string, unknown>[]> {
    await ensureReady();
    if (txClient !== undefined) {
      return queryWith(txClient, sql, params);
    }
    return queryWith(pool, sql, params);
  }

  async function countFrom(
    table: string,
    where: { readonly sql: string; readonly params: readonly unknown[] },
  ): Promise<number> {
    const rows = await runQuery(
      `SELECT COUNT(*)::int AS count FROM ${table} WHERE ${where.sql}`,
      where.params,
    );
    return numberFrom(rows[0], 'count');
  }

  async function pageRows<T>(
    table: string,
    idColumn: 'id' | 'document_id',
    where: { readonly sql: string; readonly params: readonly unknown[] },
    limit: number,
    decode: (row: Record<string, unknown>) => T,
  ): Promise<GraphStoragePage<T>> {
    const limitPlaceholder = `$${String(where.params.length + 1)}`;
    const rows = await runQuery(
      `SELECT * FROM ${table} WHERE ${where.sql} ORDER BY ${idColumn} COLLATE "C" LIMIT ${limitPlaceholder}`,
      [...where.params, limit],
    );
    return pageFromRows(rows, limit, decode, idColumn);
  }

  async function loadNeighborEdges(
    workspace: string,
    nodeIds: readonly string[],
    direction: GraphStorageNeighborDirection,
    edgeTypes: readonly string[] | undefined,
  ): Promise<GraphEdge[]> {
    if (nodeIds.length === 0) {
      return [];
    }
    const where = compileNeighborEdgesWhere(
      workspace,
      nodeIds,
      direction,
      edgeTypes,
    );
    const rows = await runQuery(
      `SELECT * FROM ${tables.edges} WHERE ${where.sql}`,
      where.params,
    );
    return rows.map(decodeEdge);
  }

  async function loadByIds<T>(
    sql: string,
    workspace: string,
    ids: readonly string[],
    decode: (row: Record<string, unknown>) => T,
    idColumn: 'id' | 'document_id' = 'id',
  ): Promise<readonly (T | undefined)[]> {
    if (ids.length === 0) {
      return [];
    }
    const rows = await runQuery(sql, [workspace, [...ids]]);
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

export function inspectPostgresGraphStorage(
  provider: GraphStorageProvider,
): PostgresGraphStorageDiagnostics {
  const diagnostics = (
    provider as GraphStorageProvider & {
      postgresDiagnostics?: () => PostgresGraphStorageDiagnostics;
    }
  ).postgresDiagnostics;
  if (diagnostics === undefined) {
    throw new KnowledgeGraphConfigurationError(
      'Provider is not a PostgreSQL graph storage instance.',
    );
  }
  return diagnostics();
}

function createOwnedPool(options: PostgresGraphStorageOptions): Pool {
  if (options.poolConfig !== undefined) {
    return new Pool(options.poolConfig);
  }
  if (options.connectionString !== undefined) {
    return new Pool({ connectionString: options.connectionString });
  }
  throw new KnowledgeGraphConfigurationError(
    'PostgreSQL graph storage requires a pool, poolConfig, or connectionString.',
  );
}

function beginSql(
  consistency: GraphStorageBeginTransactionOptions['consistency'],
): string {
  if (consistency === 'strong') {
    return 'BEGIN ISOLATION LEVEL SERIALIZABLE';
  }
  return 'BEGIN';
}

function workspaceKey(ctx: ProcessingContext): string {
  return ctx.workspace.root;
}

function numberFrom(
  row: Record<string, unknown> | undefined,
  key: string,
): number {
  const value = row?.[key];
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return 0;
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

async function queryWith(
  db: Pool | PoolClient,
  sql: string,
  params: readonly unknown[],
): Promise<Record<string, unknown>[]> {
  const result = await db.query(sql, [...params]);
  return result.rows as Record<string, unknown>[];
}
