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
import neo4j, {
  auth,
  type Driver,
  type ManagedTransaction,
  type Session,
  type Transaction,
} from 'neo4j-driver';

import {
  compileDeleteCommunitiesQuery,
  compileDeleteEdgesQuery,
  compileDeleteNodesQuery,
  compileGetCommunitiesQuery,
  compileGetDocumentsQuery,
  compileGetEdgesQuery,
  compileGetGraphMetadataQuery,
  compileGetNodesQuery,
  compileHealthQuery,
  compileListCommunitiesQuery,
  compileListDocumentsQuery,
  compileListEdgesQuery,
  compileListNodesQuery,
  compileMetricsQuery,
  compileNeighborEdgesQuery,
  compileTextSearchQuery,
  compileTraversalQuery,
  compileUpsertCommunityQuery,
  compileUpsertDocumentQuery,
  compileUpsertEdgeQuery,
  compileUpsertGraphMetadataQuery,
  compileUpsertNodeQuery,
  resolveDirection,
} from './compile-cypher.js';
import {
  METADATA_FLAT_PREFIX,
  METADATA_JSON_KEY,
  PROPERTIES_JSON_KEY,
  PROPERTY_FLAT_PREFIX,
} from './labels.js';
import {
  edgePropertyMap,
  encodeJson,
  flattenJsonObject,
  nodePropertyMap,
} from './properties.js';
import {
  decodeCommunity,
  decodeDocument,
  decodeEdge,
  decodeGraphMetadata,
  decodeNode,
  recordToPlain,
} from './records.js';
import { initializeNeo4jSchema } from './schema.js';
import { throwIfAborted } from './throw-if-aborted.js';

export interface Neo4jGraphStorageOptions {
  readonly uri?: string | undefined;
  readonly username?: string | undefined;
  readonly password?: string | undefined;
  readonly database?: string | undefined;
  readonly driver?: Driver | undefined;
  readonly name?: string | undefined;
  readonly capabilities?: GraphStorageProvider['capabilities'] | undefined;
}

const NEO4J_CAPABILITIES: GraphStorageProvider['capabilities'] = [
  'transactions',
  'native-traversal',
  'full-text-search',
  'durable',
  'strong-consistency',
  'cascade-delete',
];

export interface Neo4jGraphStorageDiagnostics {
  readonly database: string;
  readonly ownsDriver: boolean;
  readonly closed: boolean;
}

type QueryRunner = Transaction | ManagedTransaction;

export function createNeo4jGraphStorage(
  options: Neo4jGraphStorageOptions = {},
): GraphStorageProvider {
  const database = options.database ?? 'neo4j';
  const ownsDriver = options.driver === undefined;
  const driver = options.driver ?? createOwnedDriver(options);
  let closed = false;
  let txSession: Session | undefined;
  let txHandle: Transaction | undefined;
  const migrated = initialize();

  const provider: GraphStorageProvider = {
    name: options.name ?? 'neo4j-graph-storage',
    version: '0.0.0',
    kind: 'graph-storage',
    capabilities: options.capabilities ?? NEO4J_CAPABILITIES,
    execution: 'remote',

    async initialize(): Promise<void> {
      await ensureReady();
    },

    async healthCheck() {
      await ensureReady();
      await runQuery(compileHealthQuery());
      return { ok: true };
    },

    async dispose(): Promise<void> {
      if (closed) {
        return;
      }
      if (txHandle !== undefined) {
        try {
          await txHandle.rollback();
        } catch {
          // The transaction may already be closed.
        }
        txHandle = undefined;
      }
      if (txSession !== undefined) {
        await txSession.close();
        txSession = undefined;
      }
      if (ownsDriver) {
        await driver.close();
      }
      closed = true;
    },

    async upsertGraphMetadata(
      metadata: GraphMetadataInput,
      ctx: ProcessingContext,
    ): Promise<void> {
      throwIfAborted(ctx.signal);
      const normalized = normalizeGraphMetadataInput(metadata);
      const props: Record<string, unknown> = {
        workspace: workspaceKey(ctx),
        schemaVersion: normalized.schemaVersion,
        createdAt: normalized.createdAt,
        updatedAt: normalized.updatedAt,
        [PROPERTIES_JSON_KEY]: encodeJson(normalized.properties),
        ...flattenJsonObject(normalized.properties, PROPERTY_FLAT_PREFIX),
      };
      if (normalized.title !== undefined) {
        props['title'] = normalized.title;
      }
      if (normalized.description !== undefined) {
        props['description'] = normalized.description;
      }
      await runWrite(compileUpsertGraphMetadataQuery(), {
        workspace: workspaceKey(ctx),
        props,
      });
    },

    async getGraphMetadata(
      ctx: ProcessingContext,
    ): Promise<GraphMetadata | null> {
      throwIfAborted(ctx.signal);
      const rows = await runQuery(compileGetGraphMetadataQuery(), {
        workspace: workspaceKey(ctx),
      });
      const row = asMap(rows[0]?.['metadata']);
      return row === undefined ? null : decodeGraphMetadata(row);
    },

    async upsertNodes(
      nodes: readonly NodeInput[],
      ctx: ProcessingContext,
    ): Promise<void> {
      throwIfAborted(ctx.signal);
      const normalized = nodes.map((input) => normalizeNodeInput(input));
      const workspace = workspaceKey(ctx);
      await withWrite(async (tx) => {
        for (const node of normalized) {
          throwIfAborted(ctx.signal);
          await tx.run(compileUpsertNodeQuery(), {
            workspace,
            id: node.id,
            type: node.type,
            props: nodePropertyMap(workspace, node),
          });
        }
      });
    },

    async getNodes(
      ids: readonly string[],
      ctx: ProcessingContext,
    ): Promise<readonly (GraphNode | undefined)[]> {
      throwIfAborted(ctx.signal);
      if (ids.length === 0) {
        return [];
      }
      const compiled = compileGetNodesQuery(ids, workspaceKey(ctx));
      const rows = await runQuery(compiled.cypher, compiled.params);
      return mapById(ids, rows, 'node', decodeNode, 'id');
    },

    async deleteNodes(
      ids: readonly string[],
      options: GraphStorageDeleteNodesOptions | undefined,
      ctx: ProcessingContext,
    ): Promise<void> {
      throwIfAborted(ctx.signal);
      if (ids.length === 0) {
        return;
      }
      const cascade =
        options?.cascade === true ||
        (options?.cascade !== false &&
          provider.capabilities.includes('cascade-delete'));
      await runWrite(compileDeleteNodesQuery(cascade), {
        workspace: workspaceKey(ctx),
        ids: [...ids],
      });
    },

    async countNodes(
      query: GraphStorageListNodesQuery | undefined,
      ctx: ProcessingContext,
    ): Promise<number> {
      throwIfAborted(ctx.signal);
      const resolved = query ?? { limit: Number.MAX_SAFE_INTEGER };
      const compiled = compileListNodesQuery(
        { ...resolved, cursor: undefined },
        workspaceKey(ctx),
        { count: true },
      );
      return countFrom(compiled);
    },

    async listNodes(
      query: GraphStorageListNodesQuery,
      ctx: ProcessingContext,
    ): Promise<GraphStoragePage<GraphNode>> {
      throwIfAborted(ctx.signal);
      const compiled = compileListNodesQuery(query, workspaceKey(ctx), {
        count: false,
      });
      const rows = await runQuery(compiled.cypher, compiled.params);
      return pageFromMaps(rows, query.limit, 'node', decodeNode, 'id');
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
      const workspace = workspaceKey(ctx);
      await withWrite(async (tx) => {
        for (const edge of normalized) {
          throwIfAborted(ctx.signal);
          await tx.run(compileUpsertEdgeQuery(), {
            workspace,
            id: edge.id,
            source: edge.source,
            target: edge.target,
            type: edge.type,
            props: edgePropertyMap(workspace, edge),
          });
        }
      });
    },

    async getEdges(
      ids: readonly string[],
      ctx: ProcessingContext,
    ): Promise<readonly (GraphEdge | undefined)[]> {
      throwIfAborted(ctx.signal);
      if (ids.length === 0) {
        return [];
      }
      const compiled = compileGetEdgesQuery(ids, workspaceKey(ctx));
      const rows = await runQuery(compiled.cypher, compiled.params);
      return mapById(ids, rows, 'edge', decodeEdge, 'id');
    },

    async deleteEdges(
      ids: readonly string[],
      ctx: ProcessingContext,
    ): Promise<void> {
      throwIfAborted(ctx.signal);
      if (ids.length === 0) {
        return;
      }
      await runWrite(compileDeleteEdgesQuery(), {
        workspace: workspaceKey(ctx),
        ids: [...ids],
      });
    },

    async countEdges(
      query: GraphStorageListEdgesQuery | undefined,
      ctx: ProcessingContext,
    ): Promise<number> {
      throwIfAborted(ctx.signal);
      const resolved = query ?? { limit: Number.MAX_SAFE_INTEGER };
      const compiled = compileListEdgesQuery(
        { ...resolved, cursor: undefined },
        workspaceKey(ctx),
        { count: true },
      );
      return countFrom(compiled);
    },

    async listEdges(
      query: GraphStorageListEdgesQuery,
      ctx: ProcessingContext,
    ): Promise<GraphStoragePage<GraphEdge>> {
      throwIfAborted(ctx.signal);
      const compiled = compileListEdgesQuery(query, workspaceKey(ctx), {
        count: false,
      });
      const rows = await runQuery(compiled.cypher, compiled.params);
      return pageFromMaps(rows, query.limit, 'edge', decodeEdge, 'id');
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
      const compiled = compileTraversalQuery(query, workspaceKey(ctx));
      const rows = await runQuery(compiled.cypher, compiled.params);
      yield* emitTraversalSteps(query, rows, ctx.signal);
    },

    async upsertCommunities(
      communities: readonly CommunityInput[],
      ctx: ProcessingContext,
    ): Promise<void> {
      throwIfAborted(ctx.signal);
      const normalized = communities.map((input) =>
        normalizeCommunityInput(input),
      );
      const workspace = workspaceKey(ctx);
      await withWrite(async (tx) => {
        for (const community of normalized) {
          const props: Record<string, unknown> = {
            id: community.id,
            workspace,
            memberNodeIds: [...community.memberNodeIds],
            [PROPERTIES_JSON_KEY]: encodeJson(community.properties),
            [METADATA_JSON_KEY]: encodeJson(community.metadata),
            ...flattenJsonObject(community.properties, PROPERTY_FLAT_PREFIX),
            ...flattenJsonObject(community.metadata, METADATA_FLAT_PREFIX),
          };
          if (community.label !== undefined) {
            props['label'] = community.label;
          }
          await tx.run(compileUpsertCommunityQuery(), {
            workspace,
            id: community.id,
            props,
          });
        }
      });
    },

    async getCommunities(
      ids: readonly string[],
      ctx: ProcessingContext,
    ): Promise<readonly (GraphStorageCommunityRecord | undefined)[]> {
      throwIfAborted(ctx.signal);
      if (ids.length === 0) {
        return [];
      }
      const rows = await runQuery(compileGetCommunitiesQuery(), {
        workspace: workspaceKey(ctx),
        ids: [...ids],
      });
      return mapById(ids, rows, 'community', decodeCommunity, 'id');
    },

    async deleteCommunities(
      ids: readonly string[],
      ctx: ProcessingContext,
    ): Promise<void> {
      throwIfAborted(ctx.signal);
      if (ids.length === 0) {
        return;
      }
      await runWrite(compileDeleteCommunitiesQuery(), {
        workspace: workspaceKey(ctx),
        ids: [...ids],
      });
    },

    async listCommunities(
      query: GraphStorageListCommunitiesQuery,
      ctx: ProcessingContext,
    ): Promise<GraphStoragePage<GraphStorageCommunityRecord>> {
      throwIfAborted(ctx.signal);
      const compiled = compileListCommunitiesQuery(query, workspaceKey(ctx));
      const rows = await runQuery(compiled.cypher, compiled.params);
      return pageFromMaps(
        rows,
        query.limit,
        'community',
        decodeCommunity,
        'id',
      );
    },

    async upsertDocumentMetadata(
      records: readonly GraphDocumentMetadataInput[],
      ctx: ProcessingContext,
    ): Promise<void> {
      throwIfAborted(ctx.signal);
      const now = new Date().toISOString();
      const workspace = workspaceKey(ctx);
      await withWrite(async (tx) => {
        for (const record of records) {
          const previousRows = await queryWith(tx, compileGetDocumentsQuery(), {
            workspace,
            ids: [record.documentId],
          });
          const previousMap = asMap(previousRows[0]?.['document']);
          const previous =
            previousMap === undefined ? undefined : decodeDocument(previousMap);
          const ingestedAt = record.ingestedAt ?? previous?.ingestedAt ?? now;
          const updatedAt =
            record.updatedAt ?? (previous === undefined ? ingestedAt : now);
          const props: Record<string, unknown> = {
            workspace,
            documentId: record.documentId,
            propertiesJson: encodeJson(record.properties ?? {}),
            metadataJson: encodeJson(record.metadata ?? {}),
            ingestedAt,
            updatedAt,
            ...flattenJsonObject(record.properties ?? {}, PROPERTY_FLAT_PREFIX),
            ...flattenJsonObject(record.metadata ?? {}, METADATA_FLAT_PREFIX),
          };
          if (record.title !== undefined) {
            props['title'] = record.title;
          }
          if (record.mimeType !== undefined) {
            props['mimeType'] = record.mimeType;
          }
          if (record.byteLength !== undefined) {
            props['byteLength'] = record.byteLength;
          }
          if (record.checksum !== undefined) {
            props['checksum'] = record.checksum;
          }
          await tx.run(compileUpsertDocumentQuery(), {
            workspace,
            documentId: record.documentId,
            props,
          });
        }
      });
    },

    async getDocumentMetadata(
      documentIds: readonly string[],
      ctx: ProcessingContext,
    ): Promise<readonly (GraphDocumentMetadata | undefined)[]> {
      throwIfAborted(ctx.signal);
      if (documentIds.length === 0) {
        return [];
      }
      const rows = await runQuery(compileGetDocumentsQuery(), {
        workspace: workspaceKey(ctx),
        ids: [...documentIds],
      });
      return mapById(
        documentIds,
        rows,
        'document',
        decodeDocument,
        'documentId',
      );
    },

    async listDocumentMetadata(
      query: GraphStorageListDocumentsQuery,
      ctx: ProcessingContext,
    ): Promise<GraphStoragePage<GraphDocumentMetadata>> {
      throwIfAborted(ctx.signal);
      const compiled = compileListDocumentsQuery(query, workspaceKey(ctx));
      const rows = await runQuery(compiled.cypher, compiled.params);
      return pageFromMaps(
        rows,
        query.limit,
        'document',
        decodeDocument,
        'documentId',
      );
    },

    async getMetrics(ctx: ProcessingContext): Promise<GraphStorageMetrics> {
      throwIfAborted(ctx.signal);
      const rows = await runQuery(compileMetricsQuery(), {
        workspace: workspaceKey(ctx),
      });
      const row = rows[0] ?? {};
      return {
        nodeCount: numberFrom(row['nodeCount']),
        edgeCount: numberFrom(row['edgeCount']),
        communityCount: numberFrom(row['communityCount']),
        documentCount: numberFrom(row['documentCount']),
        collectedAt: new Date().toISOString(),
      };
    },

    async beginTransaction(
      _options: GraphStorageBeginTransactionOptions | undefined,
      ctx: ProcessingContext,
    ): Promise<GraphStorageTransaction> {
      throwIfAborted(ctx.signal);
      assertGraphStorageTransactionCapability(provider);
      await ensureReady();
      if (txHandle !== undefined) {
        throw new KnowledgeGraphConfigurationError(
          'A Neo4j graph storage transaction is already open.',
        );
      }
      const session = driver.session({ database });
      const opened = session.beginTransaction();
      txSession = session;
      txHandle = opened;
      const tx: GraphStorageTransaction = {
        commit: async () => {
          if (txHandle !== opened) {
            return;
          }
          await opened.commit();
          await session.close();
          txHandle = undefined;
          txSession = undefined;
        },
        rollback: async () => {
          if (txHandle !== opened) {
            return;
          }
          await opened.rollback();
          await session.close();
          txHandle = undefined;
          txSession = undefined;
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
      const compiled = compileTextSearchQuery(query, workspaceKey(ctx));
      const rows = await runQuery(compiled.cypher, compiled.params);
      return pageFromMaps(rows, query.limit, 'node', decodeNode, 'id');
    },
  };

  Object.defineProperty(provider, 'neo4jDiagnostics', {
    enumerable: false,
    value: (): Neo4jGraphStorageDiagnostics => ({
      database,
      ownsDriver,
      closed,
    }),
  });

  return provider;

  async function initialize(): Promise<void> {
    await initializeNeo4jSchema(async (cypher) => {
      const session = driver.session({ database });
      try {
        await session.executeWrite(async (tx) => {
          await tx.run(cypher);
        });
      } finally {
        await session.close();
      }
    });
  }

  async function ensureReady(): Promise<void> {
    if (closed) {
      throw new KnowledgeGraphConfigurationError(
        'Neo4j graph storage is closed.',
      );
    }
    await migrated;
  }

  async function withWrite<T>(
    work: (tx: QueryRunner) => Promise<T>,
  ): Promise<T> {
    await ensureReady();
    if (txHandle !== undefined) {
      return work(txHandle);
    }
    const session = driver.session({ database });
    try {
      return await session.executeWrite(async (tx) => work(tx));
    } finally {
      await session.close();
    }
  }

  async function runWrite(
    cypher: string,
    params: Readonly<Record<string, unknown>> = {},
  ): Promise<Record<string, unknown>[]> {
    return withWrite((tx) => queryWith(tx, cypher, params));
  }

  async function runQuery(
    cypher: string,
    params: Readonly<Record<string, unknown>> = {},
  ): Promise<Record<string, unknown>[]> {
    await ensureReady();
    if (txHandle !== undefined) {
      return queryWith(txHandle, cypher, params);
    }
    const session = driver.session({ database });
    try {
      const result = await session.run(cypher, { ...params });
      return result.records.map((record) => recordToPlain(record));
    } finally {
      await session.close();
    }
  }

  async function countFrom(compiled: {
    readonly cypher: string;
    readonly params: Readonly<Record<string, unknown>>;
  }): Promise<number> {
    const rows = await runQuery(compiled.cypher, compiled.params);
    return numberFrom(rows[0]?.['count']);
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
    const compiled = compileNeighborEdgesQuery(
      workspace,
      nodeIds,
      direction,
      edgeTypes,
    );
    const rows = await runQuery(compiled.cypher, compiled.params);
    return rows.flatMap((row) => {
      const edge = asMap(row['edge']);
      return edge === undefined ? [] : [decodeEdge(edge)];
    });
  }
}

export function inspectNeo4jGraphStorage(
  provider: GraphStorageProvider,
): Neo4jGraphStorageDiagnostics {
  const diagnostics = (
    provider as GraphStorageProvider & {
      neo4jDiagnostics?: () => Neo4jGraphStorageDiagnostics;
    }
  ).neo4jDiagnostics;
  if (diagnostics === undefined) {
    throw new KnowledgeGraphConfigurationError(
      'Provider is not a Neo4j graph storage instance.',
    );
  }
  return diagnostics();
}

function createOwnedDriver(options: Neo4jGraphStorageOptions): Driver {
  if (options.uri === undefined || options.uri.length === 0) {
    throw new KnowledgeGraphConfigurationError(
      'Neo4j graph storage requires a driver or uri.',
    );
  }
  const username = options.username ?? 'neo4j';
  const password = options.password ?? '';
  return neo4j.driver(options.uri, auth.basic(username, password));
}

function workspaceKey(ctx: ProcessingContext): string {
  return ctx.workspace.root;
}

function numberFrom(value: unknown): number {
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

function asMap(value: unknown): Record<string, unknown> | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }
  if (typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  return value as Record<string, unknown>;
}

function mapById<T>(
  ids: readonly string[],
  rows: readonly Record<string, unknown>[],
  column: string,
  decode: (row: Record<string, unknown>) => T,
  idKey: string,
): readonly (T | undefined)[] {
  const byId = new Map<string, T>();
  for (const row of rows) {
    const mapped = asMap(row[column]);
    if (mapped === undefined) {
      continue;
    }
    const id = mapped[idKey];
    if (typeof id === 'string') {
      byId.set(id, decode(mapped));
    }
  }
  return ids.map((id) => byId.get(id));
}

function pageFromMaps<T>(
  rows: readonly Record<string, unknown>[],
  limit: number,
  column: string,
  decode: (row: Record<string, unknown>) => T,
  idKey: string,
): GraphStoragePage<T> {
  const items: T[] = [];
  let lastId: string | undefined;
  for (const row of rows) {
    const mapped = asMap(row[column]);
    if (mapped === undefined) {
      continue;
    }
    items.push(decode(mapped));
    const id = mapped[idKey];
    if (typeof id === 'string') {
      lastId = id;
    }
  }
  if (items.length === limit && lastId !== undefined) {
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

async function queryWith(
  tx: QueryRunner,
  cypher: string,
  params: Readonly<Record<string, unknown>>,
): Promise<Record<string, unknown>[]> {
  const result = await tx.run(cypher, { ...params });
  return result.records.map((record) => recordToPlain(record));
}

function* emitTraversalSteps(
  query: GraphStorageTraversalQuery,
  rows: readonly Record<string, unknown>[],
  signal: AbortSignal,
): Iterable<GraphStorageTraversalStep> {
  const direction = resolveDirection(query.direction, 'out');
  const maxDepth = query.maxDepth ?? Number.MAX_SAFE_INTEGER;
  const maxSteps = query.maxSteps ?? Number.MAX_SAFE_INTEGER;
  const nodes = new Map<string, GraphNode>();
  const edgesById = new Map<string, GraphEdge>();
  for (const row of rows) {
    const nodeMap = asMap(row['node']);
    if (nodeMap !== undefined) {
      const node = decodeNode(nodeMap);
      nodes.set(node.id, node);
    }
    const edgeMap = asMap(row['edge']);
    if (edgeMap !== undefined) {
      const edge = decodeEdge(edgeMap);
      edgesById.set(edge.id, edge);
    }
  }
  const adjacency = new Map<string, GraphEdge[]>();
  for (const edge of edgesById.values()) {
    addAdj(adjacency, edge.source, edge);
    addAdj(adjacency, edge.target, edge);
  }
  const visitedNodes = new Set<string>();
  const visitedEdges = new Set<string>();
  const queue: Array<{ nodeId: string; depth: number }> = [];
  for (const nodeId of query.startNodeIds) {
    queue.push({ nodeId, depth: 0 });
  }
  let steps = 0;
  while (queue.length > 0 && steps < maxSteps) {
    throwIfAborted(signal);
    const current = queue.shift();
    if (current === undefined) {
      break;
    }
    if (!visitedNodes.has(current.nodeId) && current.depth <= maxDepth) {
      visitedNodes.add(current.nodeId);
      const node = nodes.get(current.nodeId);
      if (node !== undefined) {
        yield { kind: 'node', node, depth: current.depth };
        steps += 1;
      }
    }
    if (current.depth >= maxDepth || steps >= maxSteps) {
      continue;
    }
    const neighbors = [...(adjacency.get(current.nodeId) ?? [])].sort(
      (left, right) => (left.id < right.id ? -1 : 1),
    );
    for (const edge of neighbors) {
      if (
        visitedEdges.has(edge.id) ||
        !edgeFollows(edge, current.nodeId, direction)
      ) {
        continue;
      }
      if (
        query.edgeTypes !== undefined &&
        !query.edgeTypes.includes(edge.type)
      ) {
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
}

function addAdj(
  adjacency: Map<string, GraphEdge[]>,
  nodeId: string,
  edge: GraphEdge,
): void {
  const list = adjacency.get(nodeId);
  if (list === undefined) {
    adjacency.set(nodeId, [edge]);
    return;
  }
  list.push(edge);
}

function edgeFollows(
  edge: GraphEdge,
  nodeId: string,
  direction: GraphStorageNeighborDirection,
): boolean {
  switch (direction) {
    case 'both':
      return edge.source === nodeId || edge.target === nodeId;
    case 'out':
      if (!edge.directed) {
        return edge.source === nodeId || edge.target === nodeId;
      }
      return edge.source === nodeId;
    case 'in':
      if (!edge.directed) {
        return edge.source === nodeId || edge.target === nodeId;
      }
      return edge.target === nodeId;
    default: {
      const exhaustive: never = direction;
      return exhaustive;
    }
  }
}
