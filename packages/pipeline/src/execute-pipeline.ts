import {
  KnowledgeGraphCancelledError,
  KnowledgeGraphError,
  isKnowledgeGraphError,
} from '@knowledge-graph/contracts';
import type { ProcessingContext } from '@knowledge-graph/contracts';
import type { EventBus } from '@knowledge-graph/event-system';

import { assertNotAborted, mapWithConcurrency } from './concurrency.js';
import { createExecutionId } from './execution-id.js';
import { noopProviderLogger } from './noop-logger.js';
import {
  activeStages,
  createPipelineDefinition,
} from './pipeline-mutations.js';
import {
  stageExecutionLevels,
  validatePipelineDefinition,
} from './validate-pipeline.js';
import { StageArtifactStore } from './stage-artifacts.js';
import {
  buildStageResultCacheKey,
  cacheTagsForItem,
  collectForcedRecomputeStageIds,
  hashProvidersForStage,
  hashStageCacheConfig,
  PIPELINE_STAGE_CACHE_NAMESPACE,
  pipelineDocumentCacheTag,
  readCachedStageOutput,
  stageAllowsCacheRead,
  stageAllowsCacheWrite,
  writeCachedStageOutput,
} from './stage-cache.js';
import type {
  AnyStageDefinition,
  PipelineDocument,
  PipelineExecutionReport,
  RunPipelineOptions,
  StageErrorPolicy,
  StageExecutionStats,
  StageInputBag,
  StageItemContext,
  StageRunContext,
} from './types.js';

const DEFAULT_CONCURRENCY = 4;

export async function runPipeline(
  options: RunPipelineOptions,
): Promise<PipelineExecutionReport> {
  const pipeline = createPipelineDefinition({
    id: options.pipelineId,
    stages: options.stages,
  });
  validatePipelineDefinition(pipeline, { providers: options.providers });

  const executionId = options.executionId ?? createExecutionId();
  const signal = options.signal ?? new AbortController().signal;
  const concurrency = options.concurrency ?? DEFAULT_CONCURRENCY;
  const stages = activeStages(pipeline);
  const levels = stageExecutionLevels(stages);
  const startedAt = Date.now();

  emitLifecycle(options.events, 'pipeline:started', {
    pipelineId: pipeline.id,
    executionId,
  });

  const artifactStore = new StageArtifactStore();
  const skippedDocuments = new Set<string>();
  const failedDocuments = new Set<string>();
  const stageStats: StageExecutionStats[] = [];
  const cache = options.cache;
  const cacheNamespace =
    options.cacheNamespace ?? PIPELINE_STAGE_CACHE_NAMESPACE;
  const forcedRecompute = collectForcedRecomputeStageIds(
    stages,
    options.forceExecution,
  );
  const processingContext: ProcessingContext = {
    workspace: options.workspace,
    logger: options.logger ?? noopProviderLogger,
    signal,
    executionId,
  };

  if (cache && options.invalidateDocuments?.length) {
    const tags = options.invalidateDocuments.map((documentId) =>
      pipelineDocumentCacheTag(documentId),
    );
    await cache.invalidateByTags(
      tags,
      { namespace: cacheNamespace },
      processingContext,
    );
  }

  const stagesById = new Map(stages.map((stage) => [stage.id, stage] as const));
  const configHashesByStageId = cache
    ? new Map(
        await Promise.all(
          stages.map(
            async (stage) =>
              [stage.id, await hashStageCacheConfig(stage)] as const,
          ),
        ),
      )
    : undefined;

  const stageCacheBinding =
    cache && configHashesByStageId
      ? {
          provider: cache,
          namespace: cacheNamespace,
          pipelineId: pipeline.id,
          forcedRecompute,
          processingContext,
          stagesById,
          configHashesByStageId,
        }
      : undefined;

  try {
    assertNotAborted(signal);

    for (const level of levels) {
      assertNotAborted(signal);
      await mapWithConcurrency(level, concurrency, signal, async (stage) => {
        const stats = await executeStage({
          stage,
          documents: options.documents,
          artifactStore,
          skippedDocuments,
          failedDocuments,
          signal,
          concurrency,
          context: {
            pipelineId: pipeline.id,
            executionId,
            providers: options.providers,
            events: options.events,
            workspace: options.workspace,
            logger: options.logger ?? noopProviderLogger,
            signal,
          },
          cache: stageCacheBinding,
        });
        stageStats.push(stats);
        if (stats.failed > 0 && stage.onError === 'stop') {
          throw new KnowledgeGraphError(
            'provider',
            `Stage "${stage.id}" failed with stop policy.`,
            { context: { stageId: stage.id } },
          );
        }
      });
    }

    const durationMs = Date.now() - startedAt;
    const report = buildReport({
      pipelineId: pipeline.id,
      executionId,
      durationMs,
      status: 'completed',
      documents: options.documents,
      skippedDocuments,
      failedDocuments,
      stageStats,
    });

    emitLifecycle(options.events, 'pipeline:completed', {
      pipelineId: pipeline.id,
      executionId,
    });

    return report;
  } catch (error) {
    const durationMs = Date.now() - startedAt;
    const cancelled =
      signal.aborted ||
      (isKnowledgeGraphError(error) && error.code === 'cancelled');

    const report = buildReport({
      pipelineId: pipeline.id,
      executionId,
      durationMs,
      status: cancelled ? 'cancelled' : 'failed',
      documents: options.documents,
      skippedDocuments,
      failedDocuments,
      stageStats,
    });

    const failureError = toPipelineFailureError(error, cancelled);
    emitPipelineFailed(options.events, {
      pipelineId: pipeline.id,
      executionId,
      error: failureError,
      stageId: failureError.context?.['stageId'] as string | undefined,
    });

    return report;
  }
}

interface StageResultCacheBinding {
  readonly provider: NonNullable<RunPipelineOptions['cache']>;
  readonly namespace: string;
  readonly pipelineId: string;
  readonly forcedRecompute: ReadonlySet<string>;
  readonly processingContext: ProcessingContext;
  readonly stagesById: ReadonlyMap<string, AnyStageDefinition>;
  readonly configHashesByStageId: ReadonlyMap<string, string>;
}

interface ExecuteStageParams {
  readonly stage: AnyStageDefinition;
  readonly documents: readonly PipelineDocument[];
  readonly artifactStore: StageArtifactStore;
  readonly skippedDocuments: Set<string>;
  readonly failedDocuments: Set<string>;
  readonly signal: AbortSignal;
  readonly concurrency: number;
  readonly context: Omit<StageRunContext, 'stageId'>;
  readonly cache: StageResultCacheBinding | undefined;
}

async function executeStage(
  params: ExecuteStageParams,
): Promise<StageExecutionStats> {
  const startedAt = Date.now();
  let computed = 0;
  let reused = 0;
  let skipped = 0;
  let failed = 0;
  let degraded = 0;

  const policy = params.stage.onError ?? 'stop';

  const runContext: StageRunContext = {
    ...params.context,
    stageId: params.stage.id,
  };

  const cacheHashes = params.cache
    ? {
        providersHash: await hashProvidersForStage(
          params.stage,
          params.context.providers,
        ),
        configHash: await hashStageCacheConfig(params.stage),
      }
    : undefined;

  switch (params.stage.scope) {
    case 'global': {
      try {
        assertNotAborted(params.signal);
        const input = params.artifactStore.buildInput(
          params.stage.dependsOn,
          'global',
        );
        const resolved = await resolveStageItemOutput({
          stage: params.stage,
          runContext,
          input,
          item: undefined,
          cache: params.cache,
          cacheHashes,
        });
        params.artifactStore.setGlobal(params.stage.id, resolved.output);
        if (resolved.reused) {
          reused = 1;
        } else {
          computed = 1;
        }
      } catch (error) {
        if (isCancellation(error, params.signal)) {
          throw error;
        }
        failed = 1;
        if (policy === 'degrade') {
          degraded = 1;
          failed = 0;
          params.artifactStore.setGlobal(params.stage.id, undefined);
        } else if (policy !== 'stop') {
          failed = 1;
        }
        if (policy === 'stop') {
          throw error;
        }
      }
      break;
    }
    case 'document': {
      const work = params.documents.filter(
        (document) => !params.skippedDocuments.has(document.id),
      );
      skipped = params.documents.length - work.length;

      await mapWithConcurrency(
        work,
        params.concurrency,
        params.signal,
        async (document) => {
          const item: StageItemContext = {
            kind: 'document',
            documentId: document.id,
          };
          try {
            assertNotAborted(params.signal);
            const input = params.artifactStore.buildInput(
              params.stage.dependsOn,
              'document',
              document.id,
            );
            const resolved = await resolveStageItemOutput({
              stage: params.stage,
              runContext,
              input,
              item,
              cache: params.cache,
              cacheHashes,
            });
            params.artifactStore.setDocument(
              params.stage.id,
              document.id,
              resolved.output,
            );
            if (resolved.reused) {
              reused += 1;
            } else {
              computed += 1;
            }
          } catch (error) {
            if (isCancellation(error, params.signal)) {
              throw error;
            }
            await handleItemFailure({
              policy,
              documentId: document.id,
              error,
              skippedDocuments: params.skippedDocuments,
              failedDocuments: params.failedDocuments,
              onDegrade: () => {
                degraded += 1;
                params.artifactStore.setDocument(
                  params.stage.id,
                  document.id,
                  undefined,
                );
              },
              onSkip: () => {
                skipped += 1;
                params.skippedDocuments.add(document.id);
              },
              onFail: () => {
                failed += 1;
                params.failedDocuments.add(document.id);
              },
            });
            if (policy === 'stop') {
              throw error;
            }
          }
        },
      );
      break;
    }
    case 'chunk': {
      const chunkItems: { document: PipelineDocument; chunkId: string }[] = [];
      for (const document of params.documents) {
        if (params.skippedDocuments.has(document.id)) {
          skipped += document.chunks?.length ?? 0;
          continue;
        }
        for (const chunk of document.chunks ?? []) {
          chunkItems.push({ document, chunkId: chunk.id });
        }
      }

      await mapWithConcurrency(
        chunkItems,
        params.concurrency,
        params.signal,
        async ({ document, chunkId }) => {
          const item: StageItemContext = {
            kind: 'chunk',
            documentId: document.id,
            chunkId,
          };
          try {
            assertNotAborted(params.signal);
            const input = params.artifactStore.buildInput(
              params.stage.dependsOn,
              'chunk',
              document.id,
              chunkId,
            );
            const resolved = await resolveStageItemOutput({
              stage: params.stage,
              runContext,
              input,
              item,
              cache: params.cache,
              cacheHashes,
            });
            params.artifactStore.setChunk(
              params.stage.id,
              document.id,
              chunkId,
              resolved.output,
            );
            if (resolved.reused) {
              reused += 1;
            } else {
              computed += 1;
            }
          } catch (error) {
            if (isCancellation(error, params.signal)) {
              throw error;
            }
            await handleItemFailure({
              policy,
              documentId: document.id,
              error,
              skippedDocuments: params.skippedDocuments,
              failedDocuments: params.failedDocuments,
              onDegrade: () => {
                degraded += 1;
                params.artifactStore.setChunk(
                  params.stage.id,
                  document.id,
                  chunkId,
                  undefined,
                );
              },
              onSkip: () => {
                skipped += 1;
                params.skippedDocuments.add(document.id);
              },
              onFail: () => {
                failed += 1;
                params.failedDocuments.add(document.id);
              },
            });
            if (policy === 'stop') {
              throw error;
            }
          }
        },
      );
      break;
    }
    default: {
      const _exhaustive: never = params.stage.scope;
      return _exhaustive;
    }
  }

  return {
    stageId: params.stage.id,
    durationMs: Date.now() - startedAt,
    computed,
    reused,
    processed: computed + reused,
    skipped,
    failed,
    degraded,
  };
}

interface StageCacheHashes {
  readonly providersHash: string;
  readonly configHash: string;
}

interface ResolveStageItemOutputParams {
  readonly stage: AnyStageDefinition;
  readonly runContext: StageRunContext;
  readonly input: StageInputBag;
  readonly item: StageItemContext | undefined;
  readonly cache: StageResultCacheBinding | undefined;
  readonly cacheHashes: StageCacheHashes | undefined;
}

async function resolveStageItemOutput(
  params: ResolveStageItemOutputParams,
): Promise<{ readonly output: unknown; readonly reused: boolean }> {
  const { stage, runContext, input, item, cache, cacheHashes } = params;

  if (
    cache &&
    cacheHashes &&
    stageAllowsCacheRead(stage, cache.forcedRecompute)
  ) {
    const key = await buildStageResultCacheKey({
      pipelineId: cache.pipelineId,
      stage,
      stageInput: input,
      item,
      providersHash: cacheHashes.providersHash,
      configHash: cacheHashes.configHash,
      stagesById: cache.stagesById,
      configHashesByStageId: cache.configHashesByStageId,
    });
    const cached = await readCachedStageOutput(
      cache.provider,
      key,
      cache.namespace,
      runContext,
    );
    if (cached !== undefined) {
      return { output: cached, reused: true };
    }

    const output = await stage.run(runContext, input, item);
    if (stageAllowsCacheWrite(stage)) {
      await writeCachedStageOutput(
        cache.provider,
        key,
        output,
        cache.namespace,
        cacheTagsForItem(item),
        runContext,
      );
    }
    return { output, reused: false };
  }

  const output = await stage.run(runContext, input, item);
  if (cache && cacheHashes && stageAllowsCacheWrite(stage)) {
    const key = await buildStageResultCacheKey({
      pipelineId: cache.pipelineId,
      stage,
      stageInput: input,
      item,
      providersHash: cacheHashes.providersHash,
      configHash: cacheHashes.configHash,
      stagesById: cache.stagesById,
      configHashesByStageId: cache.configHashesByStageId,
    });
    await writeCachedStageOutput(
      cache.provider,
      key,
      output,
      cache.namespace,
      cacheTagsForItem(item),
      runContext,
    );
  }
  return { output, reused: false };
}

interface ItemFailureParams {
  readonly policy: StageErrorPolicy;
  readonly documentId: string;
  readonly error: unknown;
  readonly skippedDocuments: Set<string>;
  readonly failedDocuments: Set<string>;
  readonly onDegrade: () => void;
  readonly onSkip: () => void;
  readonly onFail: () => void;
}

async function handleItemFailure(params: ItemFailureParams): Promise<void> {
  switch (params.policy) {
    case 'degrade':
      params.onDegrade();
      return;
    case 'skip-document':
      params.onSkip();
      params.skippedDocuments.add(params.documentId);
      return;
    case 'stop':
      params.onFail();
      params.failedDocuments.add(params.documentId);
      return;
    default: {
      const _exhaustive: never = params.policy;
      return _exhaustive;
    }
  }
}

function buildReport(input: {
  readonly pipelineId: string;
  readonly executionId: string;
  readonly durationMs: number;
  readonly status: PipelineExecutionReport['status'];
  readonly documents: readonly PipelineDocument[];
  readonly skippedDocuments: Set<string>;
  readonly failedDocuments: Set<string>;
  readonly stageStats: readonly StageExecutionStats[];
}): PipelineExecutionReport {
  const skipped = input.skippedDocuments.size;
  const failed = input.failedDocuments.size;
  const processed = Math.max(0, input.documents.length - skipped - failed);

  return {
    pipelineId: input.pipelineId,
    executionId: input.executionId,
    status: input.status,
    durationMs: input.durationMs,
    documents: {
      total: input.documents.length,
      processed,
      failed,
      skipped,
    },
    stages: input.stageStats,
  };
}

function emitLifecycle(
  events: EventBus,
  type: 'pipeline:started' | 'pipeline:completed',
  payload: { pipelineId: string; executionId: string },
): void {
  events.emit(type, payload);
}

function emitPipelineFailed(
  events: EventBus,
  payload: {
    pipelineId: string;
    executionId: string;
    error: KnowledgeGraphError;
    stageId?: string | undefined;
  },
): void {
  const envelope = {
    pipelineId: payload.pipelineId,
    executionId: payload.executionId,
    error: payload.error,
    ...(payload.stageId === undefined ? {} : { stageId: payload.stageId }),
  };
  events.emit('pipeline:failed', envelope);
}

function isCancellation(error: unknown, signal: AbortSignal): boolean {
  return (
    signal.aborted ||
    (isKnowledgeGraphError(error) && error.code === 'cancelled')
  );
}

function toPipelineFailureError(
  error: unknown,
  cancelled: boolean,
): KnowledgeGraphError {
  if (isKnowledgeGraphError(error)) {
    return error;
  }
  if (cancelled) {
    return new KnowledgeGraphCancelledError(
      'Pipeline execution was cancelled.',
    );
  }
  if (error instanceof Error) {
    return new KnowledgeGraphError('provider', error.message, {
      context: { cause: error.message },
    });
  }
  return new KnowledgeGraphError('provider', String(error));
}
