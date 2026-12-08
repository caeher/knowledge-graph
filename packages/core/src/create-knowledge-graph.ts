import {
  KnowledgeGraphConfigurationError,
  normalizeKnowledgeGraphLimits,
  type AnalyticsProvider,
  type CommunityDetectionOptions,
  type EmbeddingProvider,
  type RetrievalProvider,
  type CommunityProvider,
  type GraphStorageProvider,
  type Logger,
  type ProcessingContext,
  type Provider,
  type ProviderKind,
  type ProviderWorkspace,
  type SerializationProvider,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import {
  createEventBus,
  type EventBus,
} from '@caeher/knowledge-graph-event-system';
import { createTextSearchIndex } from '@caeher/knowledge-graph-query-engine';
import {
  createGraphTypeRegistry,
  type GraphTypeRegistry,
} from '@caeher/knowledge-graph-graph-model';

import {
  createGraphExtensionState,
  type GraphExtensionState,
} from './extensions/graph-extensions.js';
import { runDetectCommunities } from './communities/detect-communities.js';
import {
  runGraphAnalysis,
  type GraphAnalysisOptions,
} from './analytics/run-graph-analysis.js';
import {
  repairVectors,
  verifyVectors,
  type GraphConsistencyOptions,
  type VectorConsistencyDeps,
} from './consistency/repair-vectors.js';
import { optionalProvider } from './optional-provider.js';
import {
  runGraphBuildStream,
  type GraphBuildStreamOptions,
} from './graph-builder/run-graph-build-stream.js';
import {
  iterateGraphPartitions,
  type GraphPartitionOptions,
} from './partitions/iterate-graph-partitions.js';
import { createGraphQueryFacade } from './create-graph-query-facade.js';
import type { GraphBuildOptions } from './graph-builder/graph-builder-types.js';
import { runGraphBuild } from './graph-builder/run-graph-build.js';
import { runGraphSync } from './graph-builder/run-graph-sync.js';
import type {
  GraphSyncOptions,
  GraphSyncSource,
} from './graph-builder/sync-types.js';
import { runGraphIngest } from './ingest/run-graph-ingest.js';
import { listRelationshipBacklinks } from './relationships/list-relationship-backlinks.js';
import {
  runGraphExport,
  runGraphImport,
  runGraphSnapshot,
  type GraphSnapshotServiceDeps,
} from './graph-snapshot/graph-snapshot-service.js';
import { createExecutionId } from './execution-id.js';
import type {
  CreateKnowledgeGraphOptions,
  GraphExportOptions,
  GraphImportOptions,
  GraphImportSource,
  GraphIngestInput,
  GraphIngestOptions,
  GraphRetrieveOptions,
  GraphSnapshotOptions,
  KnowledgeGraph,
  KnowledgeGraphHealthReport,
  KnowledgeGraphLifecycleState,
  KnowledgeGraphWorkspace,
} from './knowledge-graph-types.js';
import { registerKnowledgeGraphProviders } from './knowledge-graph-provider-config.js';
import { createGraphEntitiesFacade } from './entity-identity/create-entities-facade.js';
import {
  createManualGraphEdgesFacade,
  createManualGraphNodesFacade,
} from './manual-graph/create-manual-graph-facades.js';
import type { GraphEventBuffer } from './manual-graph/graph-event-buffer.js';
import { runGraphTransaction } from './manual-graph/run-graph-transaction.js';
import { DEFAULT_NODE_VECTOR_COLLECTIONS } from './manual-graph/vector-cleanup.js';
import { createNoopLogger } from './noop-logger.js';
import { createProviderExecutor } from './provider-executor.js';
import { createProviderRegistry } from './provider-registry.js';
import type { ProviderRegistry } from './provider-registry-types.js';
import { toProviderLogger } from './provider-logger.js';
import { createGraphVectorsFacade } from './vectors/create-graph-vectors-facade.js';
import {
  listIndexedVectorCollections,
  type VectorIndexServiceDeps,
} from './vectors/vector-index-service.js';

interface KnowledgeGraphSharedState {
  readonly registry: ProviderRegistry;
  readonly events: EventBus;
  readonly logger: Logger;
  readonly limits: ReturnType<typeof normalizeKnowledgeGraphLimits>;
  readonly pipeline: CreateKnowledgeGraphOptions['pipeline'];
  readonly extensions: GraphExtensionState;
  readonly vectorIndexDeps: VectorIndexServiceDeps;
  lifecycle: KnowledgeGraphLifecycleState;
}

function resolveTypeRegistry(
  input: CreateKnowledgeGraphOptions['types'],
): GraphTypeRegistry {
  if (input === undefined) {
    return createGraphTypeRegistry();
  }
  if (typeof input === 'object' && 'assertValidNode' in input) {
    return input;
  }
  return createGraphTypeRegistry(input);
}

function tryVectorStorage(registry: ProviderRegistry) {
  if (registry.list('vector-storage').length === 0) {
    return undefined;
  }
  return registry.get('vector-storage');
}

function normalizeWorkspace(
  workspace: string | ProviderWorkspace | undefined,
): ProviderWorkspace {
  if (workspace === undefined) {
    return { root: 'default' };
  }
  if (typeof workspace === 'string') {
    if (workspace.length === 0) {
      throw new KnowledgeGraphConfigurationError(
        'workspace must be a non-empty string when provided as shorthand.',
      );
    }
    return { root: workspace };
  }
  if (typeof workspace.root !== 'string' || workspace.root.length === 0) {
    throw new KnowledgeGraphConfigurationError(
      'workspace.root must be a non-empty string.',
      { context: { workspace } },
    );
  }
  return workspace;
}

function joinWorkspacePath(parent: string, child: string): string {
  if (parent.endsWith('/')) {
    return `${parent}${child}`;
  }
  return `${parent}/${child}`;
}

function isDisposed(state: KnowledgeGraphSharedState): boolean {
  return state.lifecycle === 'disposed';
}

function assertNotDisposed(state: KnowledgeGraphSharedState): void {
  if (isDisposed(state)) {
    throw new KnowledgeGraphConfigurationError(
      'KnowledgeGraph instance has been disposed.',
    );
  }
}

function createWorkspaceAccessor(
  shared: KnowledgeGraphSharedState,
  workspace: ProviderWorkspace,
): KnowledgeGraphWorkspace {
  const workspaceFn = (childId: string): KnowledgeGraph => {
    assertNotDisposed(shared);
    if (childId.length === 0) {
      throw new KnowledgeGraphConfigurationError(
        'workspace id must be a non-empty string.',
      );
    }
    const childWorkspace = {
      root: joinWorkspacePath(workspace.root, childId),
    };
    return createKnowledgeGraphView(shared, childWorkspace);
  };
  return Object.assign(workspaceFn, workspace);
}

function createKnowledgeGraphView(
  shared: KnowledgeGraphSharedState,
  workspace: ProviderWorkspace,
  eventBuffer?: GraphEventBuffer,
): KnowledgeGraph {
  const graphRef: { current: KnowledgeGraph | null } = { current: null };

  const manualFacadeDeps = {
    get graph(): KnowledgeGraph {
      if (graphRef.current === null) {
        throw new KnowledgeGraphConfigurationError(
          'KnowledgeGraph manual API is not ready yet.',
        );
      }
      return graphRef.current;
    },
    get storage(): GraphStorageProvider {
      return shared.registry.get('graph-storage') as GraphStorageProvider;
    },
    get vectorStorage(): VectorStorageProvider | undefined {
      return tryVectorStorage(shared.registry) as
        VectorStorageProvider | undefined;
    },
    get types(): GraphTypeRegistry {
      return shared.extensions.types;
    },
    limits: shared.limits,
    events: shared.events,
    eventBuffer,
    vectorCollections: shared.pipeline?.vectorCollections ?? [],
    indexedCollections: (ctx: ProcessingContext) =>
      listIndexedVectorCollections(shared.vectorIndexDeps, ctx),
  };

  // Se reutiliza entre consultas: cada búsqueda solo reindexa lo que cambió.
  const textIndex = createTextSearchIndex();

  const nodes = createManualGraphNodesFacade(manualFacadeDeps);
  const edges = createManualGraphEdgesFacade(manualFacadeDeps);
  const entities = createGraphEntitiesFacade(manualFacadeDeps);
  const vectors = createGraphVectorsFacade({
    get graph(): KnowledgeGraph {
      if (graphRef.current === null) {
        throw new KnowledgeGraphConfigurationError(
          'KnowledgeGraph vectors API is not ready yet.',
        );
      }
      return graphRef.current;
    },
    index: shared.vectorIndexDeps,
    createContext: () => {
      if (graphRef.current === null) {
        throw new KnowledgeGraphConfigurationError(
          'KnowledgeGraph vectors API is not ready yet.',
        );
      }
      return graphRef.current.createProcessingContext();
    },
  });

  const snapshotDeps = (): GraphSnapshotServiceDeps => ({
    storage: shared.registry.get('graph-storage') as GraphStorageProvider,
    vectorStorage: tryVectorStorage(shared.registry) as
      VectorStorageProvider | undefined,
    serialization: shared.registry.get(
      'serialization',
    ) as SerializationProvider,
    events: shared.events,
    limits: shared.limits,
    validate: shared.extensions.validate,
    vectorCollections: async (ctx) => [
      ...DEFAULT_NODE_VECTOR_COLLECTIONS,
      ...(shared.pipeline?.vectorCollections ?? []),
      ...(await listIndexedVectorCollections(shared.vectorIndexDeps, ctx)),
    ],
    createContext: () => {
      if (graphRef.current === null) {
        throw new KnowledgeGraphConfigurationError(
          'KnowledgeGraph snapshot API is not ready yet.',
        );
      }
      return graphRef.current.createProcessingContext();
    },
  });

  const consistencyDeps = (): VectorConsistencyDeps => ({
    storage: shared.registry.get('graph-storage') as GraphStorageProvider,
    index: shared.vectorIndexDeps,
    vectorCollections: shared.pipeline?.vectorCollections ?? [],
  });

  const graph: KnowledgeGraph = {
    get workspace() {
      return createWorkspaceAccessor(shared, workspace);
    },
    get limits() {
      return shared.limits;
    },
    get pipeline() {
      return shared.pipeline;
    },
    get providers() {
      return shared.registry;
    },
    get events() {
      return shared.events;
    },
    get extensions() {
      return shared.extensions.extensions;
    },
    get lifecycle() {
      return shared.lifecycle;
    },
    get nodes() {
      return nodes;
    },
    get edges() {
      return edges;
    },
    get entities() {
      return entities;
    },
    get vectors() {
      return vectors;
    },

    query() {
      assertNotDisposed(shared);
      return createGraphQueryFacade(graph, textIndex);
    },

    async backlinks(id: string) {
      assertNotDisposed(shared);
      const storage = graph.requireProvider(
        'graph-storage',
      ) as GraphStorageProvider;
      return listRelationshipBacklinks(
        storage,
        id,
        graph.createProcessingContext(),
      );
    },

    async snapshot(options?: GraphSnapshotOptions) {
      assertNotDisposed(shared);
      return runGraphSnapshot(snapshotDeps(), options);
    },

    async export(options?: GraphExportOptions) {
      assertNotDisposed(shared);
      return runGraphExport(snapshotDeps(), options);
    },

    async import(source: GraphImportSource, options?: GraphImportOptions) {
      assertNotDisposed(shared);
      return runGraphImport(snapshotDeps(), source, options);
    },

    async ingest(input: GraphIngestInput, options?: GraphIngestOptions) {
      assertNotDisposed(shared);
      return runGraphIngest(
        {
          storage: shared.registry.get('graph-storage') as GraphStorageProvider,
          registry: shared.registry,
          events: shared.events,
          limits: shared.limits,
          createContext: (partial) => graph.createProcessingContext(partial),
        },
        input,
        options,
      );
    },

    async sync(source: GraphSyncSource, options?: GraphSyncOptions) {
      assertNotDisposed(shared);
      return runGraphSync(
        {
          storage: shared.registry.get('graph-storage') as GraphStorageProvider,
          registry: shared.registry,
          events: shared.events,
          limits: shared.limits,
          vectorIndexDeps: shared.vectorIndexDeps,
          pipeline: shared.pipeline,
          createContext: (partial) => graph.createProcessingContext(partial),
        },
        source,
        options,
      );
    },

    async build(options?: GraphBuildOptions) {
      assertNotDisposed(shared);
      if (shared.lifecycle === 'created') {
        await graph.initialize();
      }
      return runGraphBuild(
        {
          storage: shared.registry.get('graph-storage') as GraphStorageProvider,
          registry: shared.registry,
          events: shared.events,
          limits: shared.limits,
          pipeline: shared.pipeline,
          extensions: shared.extensions,
          vectorIndexDeps: shared.vectorIndexDeps,
          workspace,
          createContext: (partial) => graph.createProcessingContext(partial),
        },
        options,
      );
    },

    async buildStream(options?: GraphBuildStreamOptions) {
      assertNotDisposed(shared);
      if (shared.lifecycle === 'created') {
        await graph.initialize();
      }
      return runGraphBuildStream(
        {
          storage: shared.registry.get('graph-storage') as GraphStorageProvider,
          registry: shared.registry,
          events: shared.events,
          limits: shared.limits,
          pipeline: shared.pipeline,
          extensions: shared.extensions,
          vectorIndexDeps: shared.vectorIndexDeps,
          workspace,
          createContext: (partial) => graph.createProcessingContext(partial),
        },
        options,
      );
    },

    partitions(options?: GraphPartitionOptions) {
      assertNotDisposed(shared);
      return iterateGraphPartitions(
        graph.requireProvider('graph-storage') as GraphStorageProvider,
        graph.createProcessingContext({ signal: options?.signal }),
        options,
      );
    },

    async detectCommunities(options?: CommunityDetectionOptions) {
      assertNotDisposed(shared);
      return runDetectCommunities(
        {
          storage: shared.registry.get('graph-storage') as GraphStorageProvider,
          community: graph.requireProvider('community') as CommunityProvider,
          limits: shared.limits,
          events: shared.events,
          eventBuffer,
          registry: shared.registry,
          createContext: () => graph.createProcessingContext(),
        },
        options,
      );
    },

    async analyze(options: GraphAnalysisOptions) {
      assertNotDisposed(shared);
      return runGraphAnalysis(
        {
          storage: graph.requireProvider(
            'graph-storage',
          ) as GraphStorageProvider,
          analytics: graph.requireProvider('analytics') as AnalyticsProvider,
          limits: shared.limits,
          ctx: graph.createProcessingContext(),
        },
        options,
      );
    },

    async retrieve(question: string, options: GraphRetrieveOptions = {}) {
      assertNotDisposed(shared);
      const { metadata, signal, ...request } = options;
      const ctx = graph.createProcessingContext({ signal });
      const retrieval = graph.requireProvider('retrieval') as RetrievalProvider;
      return retrieval.retrieve(
        {
          ...request,
          query: question,
          access: { workspace: ctx.workspace.root, metadata: metadata ?? {} },
          sources: {
            storage: graph.requireProvider(
              'graph-storage',
            ) as GraphStorageProvider,
            vectorStorage: optionalProvider<VectorStorageProvider>(
              shared.registry,
              'vector-storage',
            ),
            embedding: optionalProvider<EmbeddingProvider>(
              shared.registry,
              'embedding',
            ),
          },
        },
        ctx,
      );
    },

    async verify(options: GraphConsistencyOptions = {}) {
      assertNotDisposed(shared);
      return verifyVectors(
        consistencyDeps(),
        graph.createProcessingContext(options),
      );
    },

    async repair(options: GraphConsistencyOptions = {}) {
      assertNotDisposed(shared);
      return repairVectors(
        consistencyDeps(),
        graph.createProcessingContext(options),
      );
    },

    async initialize(): Promise<void> {
      assertNotDisposed(shared);
      if (shared.lifecycle === 'ready') {
        return;
      }
      shared.lifecycle = 'initializing';
      try {
        // Las llamadas simultáneas comparten la inicialización del registro.
        await shared.registry.initialize();
        if (!isDisposed(shared)) {
          shared.lifecycle = 'ready';
        }
      } catch (error) {
        if (!isDisposed(shared)) {
          shared.lifecycle = 'created';
        }
        throw error;
      }
    },

    async healthCheck(): Promise<KnowledgeGraphHealthReport> {
      assertNotDisposed(shared);
      const providers = await shared.registry.healthCheck();
      return { ok: providers.ok, providers };
    },

    async dispose(): Promise<void> {
      if (shared.lifecycle === 'disposed') {
        return;
      }
      shared.lifecycle = 'disposed';
      await shared.registry.dispose();
    },

    requireProvider<K extends ProviderKind>(kind: K): Provider<K> {
      assertNotDisposed(shared);
      if (shared.registry.list(kind).length === 0) {
        throw new KnowledgeGraphConfigurationError(
          `No provider registered for category "${String(kind)}". Configure providers.${String(kind)} or the matching alias.`,
          { context: { kind, category: kind } },
        );
      }
      return shared.registry.get(kind);
    },

    createProcessingContext(partial?: {
      readonly signal?: AbortSignal | undefined;
      readonly executionId?: string | undefined;
    }): ProcessingContext {
      assertNotDisposed(shared);
      const executionId = partial?.executionId ?? createExecutionId('kg');
      return {
        signal: partial?.signal ?? new AbortController().signal,
        workspace,
        executionId,
        logger: toProviderLogger(shared.logger.child({ executionId })),
      };
    },

    async transaction<T>(
      fn: (scopedGraph: KnowledgeGraph) => Promise<T>,
    ): Promise<T> {
      assertNotDisposed(shared);
      const storage = graph.requireProvider(
        'graph-storage',
      ) as GraphStorageProvider;
      return runGraphTransaction(
        graph,
        storage,
        eventBuffer,
        (buffer) => createKnowledgeGraphView(shared, workspace, buffer),
        fn,
      );
    },

    async [Symbol.asyncDispose](): Promise<void> {
      await graph.dispose();
    },
  };

  graphRef.current = graph;
  return graph;
}

export function createKnowledgeGraph(
  options: CreateKnowledgeGraphOptions = {},
): KnowledgeGraph {
  const limits = normalizeKnowledgeGraphLimits(options.limits);
  const logger = options.logger ?? createNoopLogger();
  const events = options.events ?? createEventBus();
  const workspace = normalizeWorkspace(options.workspace);
  const registry = createProviderRegistry({ logger, events });

  registerKnowledgeGraphProviders(registry, options.providers);

  const executor = createProviderExecutor();
  const shared: KnowledgeGraphSharedState = {
    registry,
    events,
    logger,
    limits,
    pipeline: options.pipeline,
    extensions: createGraphExtensionState(resolveTypeRegistry(options.types)),
    vectorIndexDeps: { registry, executor, limits },
    lifecycle: 'created',
  };

  return createKnowledgeGraphView(shared, workspace);
}
