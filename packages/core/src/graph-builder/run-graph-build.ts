import type {
  CacheProvider,
  GraphStorageProvider,
  KnowledgeGraphLimits,
  ProcessingContext,
  VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import type { EventBus } from '@caeher/knowledge-graph-event-system';
import { runPipeline } from '@caeher/knowledge-graph-pipeline';

import { trySettlePendingVectors } from '../consistency/repair-vectors.js';
import type { GraphExtensionState } from '../extensions/graph-extensions.js';
import { createExecutionId } from '../execution-id.js';
import type { KnowledgeGraphPipelineConfig } from '../knowledge-graph-types.js';
import { optionalProvider } from '../optional-provider.js';
import type { ProviderRegistry } from '../provider-registry-types.js';
import type { VectorIndexServiceDeps } from '../vectors/vector-index-service.js';
import {
  createBuildStages,
  type BuildPipelinePlan,
  type CreateBuildStagesOptions,
} from './create-build-stages.js';
import {
  DEFAULT_GRAPH_PIPELINE_PRESET,
  DEFAULT_MIN_ENTITY_CONFIDENCE,
  DEFAULT_MIN_KEYWORD_SCORE,
  type GraphBuildOptions,
  type GraphBuildReport,
  type GraphPipelinePreset,
} from './graph-builder-types.js';
import {
  listRemovedDocumentIds,
  loadIngestedDocuments,
  stampLastBuiltChecksums,
  toPipelineDocuments,
} from './load-ingested-documents.js';
import { resolveOrphanNodePolicy } from './orphan-node-policy.js';
import {
  deleteDocumentVectors,
  type RetireDocumentEvidenceDeps,
} from './retire-document-evidence.js';
import type { GraphBuildPersistResultRef } from './stages/persist-stage.js';

export interface GraphBuildServiceDeps {
  readonly storage: GraphStorageProvider;
  readonly registry: ProviderRegistry;
  readonly events: EventBus;
  readonly limits: KnowledgeGraphLimits;
  readonly pipeline: KnowledgeGraphPipelineConfig | undefined;
  readonly extensions: GraphExtensionState;
  readonly vectorIndexDeps: VectorIndexServiceDeps;
  readonly workspace: { readonly root: string };
  readonly createContext: (partial?: {
    readonly signal?: AbortSignal | undefined;
    readonly executionId?: string | undefined;
  }) => ProcessingContext;
}

export function resolvePreset(
  pipeline: KnowledgeGraphPipelineConfig | undefined,
  options: GraphBuildOptions | undefined,
): GraphPipelinePreset {
  return options?.preset ?? pipeline?.preset ?? DEFAULT_GRAPH_PIPELINE_PRESET;
}

export function pipelineIdFor(preset: GraphPipelinePreset): string {
  switch (preset) {
    case 'notes':
      return 'graph-builder-notes';
    case 'documents':
      return 'graph-builder-documents';
    case 'code':
      return 'graph-builder-code';
    default: {
      const _exhaustive: never = preset;
      return _exhaustive;
    }
  }
}

function persistCounts(ref: GraphBuildPersistResultRef): {
  readonly nodesUpserted: number;
  readonly nodesUnchanged: number;
  readonly edgesUpserted: number;
  readonly edgesUnchanged: number;
} {
  return {
    nodesUpserted: ref.current?.nodesUpserted ?? 0,
    nodesUnchanged: ref.current?.nodesUnchanged ?? 0,
    edgesUpserted: ref.current?.edgesUpserted ?? 0,
    edgesUnchanged: ref.current?.edgesUnchanged ?? 0,
  };
}

/** Etapas de la construcción con la configuración del grafo. */
export function planGraphBuild(
  deps: GraphBuildServiceDeps,
  options: Pick<
    CreateBuildStagesOptions,
    | 'preset'
    | 'documents'
    | 'persistResultRef'
    | 'removedDocumentIds'
    | 'orphanNodes'
    | 'forceExecution'
    | 'commit'
  >,
): BuildPipelinePlan {
  return createBuildStages({
    ...options,
    registry: deps.registry,
    storage: deps.storage,
    events: deps.events,
    limits: deps.limits,
    workspaceId: deps.workspace.root,
    minKeywordScore:
      deps.pipeline?.minKeywordScore ?? DEFAULT_MIN_KEYWORD_SCORE,
    minEntityConfidence:
      deps.pipeline?.minEntityConfidence ?? DEFAULT_MIN_ENTITY_CONFIDENCE,
    vectorIndexDeps: deps.vectorIndexDeps,
    extensions: deps.extensions,
    relationshipEngine: deps.pipeline?.relationships,
  });
}

export function createRetireDeps(
  deps: GraphBuildServiceDeps,
  ctx: ProcessingContext,
): RetireDocumentEvidenceDeps {
  return {
    storage: deps.storage,
    events: deps.events,
    limits: deps.limits,
    ctx,
    cache: optionalProvider<CacheProvider>(deps.registry, 'cache'),
    vectorStorage: optionalProvider<VectorStorageProvider>(
      deps.registry,
      'vector-storage',
    ),
    vectorIndexDeps: deps.vectorIndexDeps,
    extraVectorCollections: deps.pipeline?.vectorCollections ?? [],
  };
}

export async function runGraphBuild(
  deps: GraphBuildServiceDeps,
  options?: GraphBuildOptions,
): Promise<GraphBuildReport> {
  const startedAt = Date.now();
  const preset = resolvePreset(deps.pipeline, options);
  const executionId = options?.executionId ?? createExecutionId('build');
  const ctx = deps.createContext({
    executionId,
    ...(options?.signal === undefined ? {} : { signal: options.signal }),
  });
  if (ctx.signal.aborted) {
    const pipeline = await runPipeline({
      pipelineId: deps.pipeline?.id ?? pipelineIdFor(preset),
      stages: [],
      documents: [],
      providers: deps.registry,
      events: deps.events,
      workspace: deps.workspace,
      logger: ctx.logger,
      signal: ctx.signal,
      executionId,
    });
    return {
      status: pipeline.status,
      pipelineId: pipeline.pipelineId,
      executionId,
      durationMs: Date.now() - startedAt,
      preset,
      omittedStages: [],
      pipeline,
      ...persistCounts({ current: undefined }),
    };
  }
  const documents = await loadIngestedDocuments(deps.storage, ctx);
  const orphanNodes = resolveOrphanNodePolicy(
    options?.orphanNodes ?? deps.pipeline?.orphanNodes,
  );
  const retireDeps = createRetireDeps(deps, ctx);
  const removedIds = await listRemovedDocumentIds(deps.storage, ctx);
  // Los extractores por similitud no deben ver documentos dados de baja. Su
  // evidencia se retira al persistir, junto con la sustitución del resto.
  await deleteDocumentVectors(retireDeps, removedIds);
  const persistResultRef: GraphBuildPersistResultRef = { current: undefined };
  const plan = planGraphBuild(deps, {
    preset,
    documents,
    persistResultRef,
    removedDocumentIds: removedIds,
    orphanNodes,
    forceExecution: options?.forceExecution,
  });

  const pipeline = await runPipeline({
    pipelineId: deps.pipeline?.id ?? pipelineIdFor(preset),
    stages: plan.stages,
    documents: toPipelineDocuments(documents),
    providers: deps.registry,
    events: deps.events,
    workspace: deps.workspace,
    logger: ctx.logger,
    signal: ctx.signal,
    executionId,
    ...(plan.cache === undefined ? {} : { cache: plan.cache as CacheProvider }),
    ...(options?.forceExecution === undefined
      ? {}
      : { forceExecution: options.forceExecution }),
    ...(options?.invalidateDocuments === undefined
      ? {}
      : { invalidateDocuments: options.invalidateDocuments }),
    ...(options?.onProgress === undefined
      ? {}
      : {
          onProgress: (update) => {
            options.onProgress?.({
              ...update,
              phase: update.stageId === 'persist' ? 'persist' : 'pipeline',
            });
          },
        }),
  });

  await trySettlePendingVectors(
    {
      storage: deps.storage,
      index: deps.vectorIndexDeps,
      vectorCollections: deps.pipeline?.vectorCollections ?? [],
    },
    ctx,
  );

  const persistStageOutput = persistCounts(persistResultRef);
  if (pipeline.status === 'completed') {
    await stampLastBuiltChecksums(deps.storage, ctx, documents);
  }
  return {
    status: pipeline.status,
    pipelineId: pipeline.pipelineId,
    executionId: pipeline.executionId,
    durationMs: Date.now() - startedAt,
    preset,
    omittedStages: plan.omittedStages,
    pipeline,
    ...persistStageOutput,
  };
}
