import {
  KnowledgeGraphCancelledError,
  KnowledgeGraphError,
  isKnowledgeGraphError,
} from '@knowledge-graph/contracts';
import type {
  ProcessingContext,
  ProviderLogger,
} from '@knowledge-graph/contracts';

import { mapWithConcurrency } from './concurrency.js';
import { createExecutionId } from './execution-id.js';
import { noopProviderLogger } from './noop-logger.js';
import {
  activeStages,
  createPipelineDefinition,
} from './pipeline-mutations.js';
import { StageArtifactStore } from './stage-artifacts.js';
import { createStageCacheSession } from './stage-cache-session.js';
import {
  collectForcedRecomputeStageIds,
  PIPELINE_STAGE_CACHE_NAMESPACE,
  pipelineDocumentCacheTag,
} from './stage-cache.js';
import type {
  AnyStageDefinition,
  PipelineDocument,
  PipelineExecutionReport,
  PipelineItemError,
  PipelineRunStatus,
  RunPipelineOptions,
  StageExecutionStats,
  StageItemContext,
  StageRunContext,
} from './types.js';
import {
  stageExecutionLevels,
  validatePipelineDefinition,
} from './validate-pipeline.js';

const DEFAULT_CONCURRENCY = 4;

interface StageProgress {
  readonly stage: AnyStageDefinition;
  startedAt: number | undefined;
  finishedAt: number;
  computed: number;
  reused: number;
  skipped: number;
  failed: number;
  degraded: number;
}

/** Unidad de trabajo: una etapa aplicada a un documento, un chunk o al conjunto. */
interface WorkItem {
  readonly progress: StageProgress;
  readonly document: PipelineDocument | undefined;
  readonly item: StageItemContext | undefined;
}

/** Error de una etapa con política `stop`; conserva el origen para el informe. */
class StageStopped extends Error {
  constructor(
    readonly stageId: string,
    override readonly cause: unknown,
  ) {
    super(`Stage "${stageId}" failed with stop policy.`);
  }
}

function withLogFields(
  logger: ProviderLogger,
  fields: Readonly<Record<string, unknown>>,
): ProviderLogger {
  return {
    debug: (message, context) => {
      logger.debug(message, { ...fields, ...context });
    },
    info: (message, context) => {
      logger.info(message, { ...fields, ...context });
    },
    warn: (message, context) => {
      logger.warn(message, { ...fields, ...context });
    },
    error: (message, context) => {
      logger.error(message, { ...fields, ...context });
    },
  };
}

function createWorkItems(
  progress: StageProgress,
  documents: readonly PipelineDocument[],
): readonly WorkItem[] {
  const { scope } = progress.stage;
  switch (scope) {
    case 'global':
      return [{ progress, document: undefined, item: undefined }];
    case 'document':
      return documents.map((document) => ({
        progress,
        document,
        item: { kind: 'document', documentId: document.id },
      }));
    case 'chunk':
      return documents.flatMap((document) =>
        (document.chunks ?? []).map((chunk) => ({
          progress,
          document,
          item: {
            kind: 'chunk' as const,
            documentId: document.id,
            chunkId: chunk.id,
          },
        })),
      );
    default: {
      const _exhaustive: never = scope;
      return _exhaustive;
    }
  }
}

function toStats(progress: StageProgress): StageExecutionStats {
  const { stage, startedAt, finishedAt, ...counts } = progress;
  return {
    stageId: stage.id,
    durationMs: startedAt === undefined ? 0 : finishedAt - startedAt,
    ...counts,
    processed: counts.computed + counts.reused,
  };
}

function toItemError(work: WorkItem, error: unknown): PipelineItemError {
  return {
    stageId: work.progress.stage.id,
    ...(work.item === undefined ? {} : { documentId: work.item.documentId }),
    ...(work.item?.kind === 'chunk' ? { chunkId: work.item.chunkId } : {}),
    policy: work.progress.stage.onError ?? 'stop',
    ...(isKnowledgeGraphError(error) ? { code: error.code } : {}),
    message: error instanceof Error ? error.message : String(error),
  };
}

function toFailure(error: unknown, cancelled: boolean): KnowledgeGraphError {
  const cause = error instanceof StageStopped ? error.cause : error;
  if (cancelled) {
    return isKnowledgeGraphError(cause) && cause.code === 'cancelled'
      ? cause
      : new KnowledgeGraphCancelledError('Pipeline execution was cancelled.');
  }
  if (isKnowledgeGraphError(cause)) {
    return cause;
  }
  return new KnowledgeGraphError(
    'provider',
    cause instanceof Error ? cause.message : String(cause),
    {
      cause,
      ...(error instanceof StageStopped
        ? { context: { stageId: error.stageId } }
        : {}),
    },
  );
}

export async function runPipeline(
  options: RunPipelineOptions,
): Promise<PipelineExecutionReport> {
  const pipeline = createPipelineDefinition({
    id: options.pipelineId,
    stages: options.stages,
  });
  validatePipelineDefinition(pipeline, { providers: options.providers });
  const stages = activeStages(pipeline);
  const forcedRecompute = collectForcedRecomputeStageIds(
    stages,
    options.forceExecution,
  );

  const { documents, events } = options;
  const executionId = options.executionId ?? createExecutionId();
  const startedAt = Date.now();
  // Una etapa con política `stop` también interrumpe el trabajo en curso.
  const stopController = new AbortController();
  const signal =
    options.signal === undefined
      ? stopController.signal
      : AbortSignal.any([options.signal, stopController.signal]);
  const logger = withLogFields(options.logger ?? noopProviderLogger, {
    executionId,
    pipelineId: pipeline.id,
  });
  const processingContext: ProcessingContext = {
    workspace: options.workspace,
    logger,
    signal,
    executionId,
  };

  const artifacts = new StageArtifactStore();
  const skippedDocuments = new Set<string>();
  const failedDocuments = new Set<string>();
  const errors: PipelineItemError[] = [];
  const progressById = new Map<string, StageProgress>(
    stages.map((stage) => [
      stage.id,
      {
        stage,
        startedAt: undefined,
        finishedAt: 0,
        computed: 0,
        reused: 0,
        skipped: 0,
        failed: 0,
        degraded: 0,
      },
    ]),
  );
  const levels = stageExecutionLevels(stages).map((level) =>
    level.flatMap((stage) =>
      createWorkItems(progressById.get(stage.id)!, documents),
    ),
  );
  const pendingByDocument = new Map<string, number>();
  for (const { document } of levels.flat()) {
    if (document !== undefined) {
      pendingByDocument.set(
        document.id,
        (pendingByDocument.get(document.id) ?? 0) + 1,
      );
    }
  }

  const buildReport = (status: PipelineRunStatus): PipelineExecutionReport => ({
    pipelineId: pipeline.id,
    executionId,
    status,
    durationMs: Date.now() - startedAt,
    documents: {
      total: documents.length,
      // En una ejecución interrumpida solo cuentan los que terminaron todo.
      processed: documents.filter(
        ({ id }) =>
          !skippedDocuments.has(id) &&
          !failedDocuments.has(id) &&
          (status === 'completed' || pendingByDocument.get(id) === 0),
      ).length,
      failed: failedDocuments.size,
      skipped: skippedDocuments.size,
    },
    stages: levels
      .flatMap((level) => [...new Set(level.map((work) => work.progress))])
      .concat(
        // Etapas sin elementos (p. ej. por chunk sin chunks).
        [...progressById.values()].filter(
          (progress) =>
            !levels.some((level) =>
              level.some((work) => work.progress === progress),
            ),
        ),
      )
      .map(toStats),
    errors,
  });

  events.emit('pipeline:started', { pipelineId: pipeline.id, executionId });

  try {
    signal.throwIfAborted();
    const cacheSession =
      options.cache === undefined
        ? undefined
        : await createStageCacheSession({
            provider: options.cache,
            namespace: options.cacheNamespace ?? PIPELINE_STAGE_CACHE_NAMESPACE,
            pipelineId: pipeline.id,
            stages,
            providers: options.providers,
            forcedRecompute,
          });
    if (
      options.cache !== undefined &&
      options.invalidateDocuments !== undefined &&
      options.invalidateDocuments.length > 0
    ) {
      await options.cache.invalidateByTags(
        options.invalidateDocuments.map(pipelineDocumentCacheTag),
        { namespace: options.cacheNamespace ?? PIPELINE_STAGE_CACHE_NAMESPACE },
        processingContext,
      );
    }

    const runWorkItem = async (work: WorkItem): Promise<void> => {
      const { progress, document, item } = work;
      const { stage } = progress;
      if (document !== undefined && skippedDocuments.has(document.id)) {
        progress.skipped += 1;
        return;
      }
      progress.startedAt ??= Date.now();
      const context: StageRunContext = {
        ...processingContext,
        logger: withLogFields(logger, { stageId: stage.id }),
        pipelineId: pipeline.id,
        stageId: stage.id,
        providers: options.providers,
        events,
      };
      const chunkId = item?.kind === 'chunk' ? item.chunkId : undefined;
      try {
        const input = {
          ...document?.data,
          ...artifacts.buildInput(
            stage.dependsOn,
            stage.scope,
            document?.id,
            chunkId,
            documents.filter(({ id }) => !skippedDocuments.has(id)),
          ),
        };
        const run = () => stage.run(context, input, item);
        const result =
          cacheSession === undefined
            ? { output: await run(), reused: false }
            : await cacheSession.resolve(
                { stage, input, item, document, context },
                run,
              );
        artifacts.set(stage, document?.id, chunkId, result.output);
        progress[result.reused ? 'reused' : 'computed'] += 1;
        options.onProgress?.({
          pipelineId: pipeline.id,
          executionId,
          stageId: stage.id,
          computed: progress.computed,
          reused: progress.reused,
          skipped: progress.skipped,
          failed: progress.failed,
          degraded: progress.degraded,
        });
        if (document !== undefined) {
          pendingByDocument.set(
            document.id,
            (pendingByDocument.get(document.id) ?? 0) - 1,
          );
        }
      } catch (error) {
        if (
          signal.aborted ||
          (isKnowledgeGraphError(error) && error.code === 'cancelled')
        ) {
          throw error;
        }
        errors.push(toItemError(work, error));
        const policy = stage.onError ?? 'stop';
        switch (policy) {
          case 'degrade':
            progress.degraded += 1;
            artifacts.set(stage, document?.id, chunkId, undefined);
            return;
          case 'skip-document':
            if (document === undefined) {
              progress.failed += 1;
            } else {
              progress.skipped += 1;
              skippedDocuments.add(document.id);
            }
            return;
          case 'stop': {
            progress.failed += 1;
            if (document !== undefined) {
              failedDocuments.add(document.id);
            }
            const stopped = new StageStopped(stage.id, error);
            stopController.abort(stopped);
            throw stopped;
          }
          default: {
            const _exhaustive: never = policy;
            return _exhaustive;
          }
        }
      } finally {
        progress.finishedAt = Date.now();
      }
    };

    for (const level of levels) {
      await mapWithConcurrency(
        level,
        options.concurrency ?? DEFAULT_CONCURRENCY,
        signal,
        runWorkItem,
      );
    }
  } catch (error) {
    const stopped: unknown = stopController.signal.reason;
    const cause = stopped instanceof StageStopped ? stopped : error;
    const cancelled =
      !(cause instanceof StageStopped) &&
      (options.signal?.aborted === true ||
        (isKnowledgeGraphError(error) && error.code === 'cancelled'));
    events.emit('pipeline:failed', {
      pipelineId: pipeline.id,
      executionId,
      error: toFailure(cause, cancelled),
      ...(cause instanceof StageStopped ? { stageId: cause.stageId } : {}),
    });
    return buildReport(cancelled ? 'cancelled' : 'failed');
  }

  events.emit('pipeline:completed', { pipelineId: pipeline.id, executionId });
  return buildReport('completed');
}
