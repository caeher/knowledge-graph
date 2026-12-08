import type {
  CacheProvider,
  ProviderResolver,
} from '@caeher/knowledge-graph-contracts';

import {
  canonicalHash,
  toStrictJson,
  UncacheableValueError,
} from './strict-json.js';
import {
  buildStageResultCacheKey,
  cacheTagsForItem,
  hashProvidersForStage,
  hashStageCacheConfig,
  hashStageLineages,
  lookupCachedStageOutput,
  stageAllowsCacheRead,
  stageAllowsCacheWrite,
  writeCachedStageOutput,
} from './stage-cache.js';
import type {
  AnyStageDefinition,
  PipelineDocument,
  StageInputBag,
  StageItemContext,
  StageRunContext,
} from './types.js';

export interface StageCacheRequest {
  readonly stage: AnyStageDefinition;
  readonly input: StageInputBag;
  readonly item: StageItemContext | undefined;
  readonly document: PipelineDocument | undefined;
  readonly context: StageRunContext;
}

export interface StageCacheSession {
  resolve(
    request: StageCacheRequest,
    run: () => Promise<unknown>,
  ): Promise<{ readonly output: unknown; readonly reused: boolean }>;
}

/**
 * Reutiliza salidas durante una ejecución. La caché solo ahorra trabajo: si falla o
 * el valor no es JSON exacto, la etapa se ejecuta con normalidad.
 */
export async function createStageCacheSession(options: {
  readonly provider: CacheProvider;
  readonly namespace: string;
  readonly pipelineId: string;
  readonly stages: readonly AnyStageDefinition[];
  readonly providers: ProviderResolver;
  readonly forcedRecompute: ReadonlySet<string>;
}): Promise<StageCacheSession> {
  const { provider, namespace, stages } = options;
  const stagesById = new Map(stages.map((stage) => [stage.id, stage] as const));
  const configHashesByStageId = await hashStageLineages(stages);
  const ownHashes = new Map(
    await Promise.all(
      stages.map(
        async (stage) =>
          [
            stage.id,
            {
              configHash: await hashStageCacheConfig(stage),
              providersHash: await hashProvidersForStage(
                stage,
                options.providers,
              ),
            },
          ] as const,
      ),
    ),
  );
  const contentHashes = new Map<string, Promise<string | undefined>>();

  const contentHashOf = (
    document: PipelineDocument | undefined,
    item: StageItemContext | undefined,
  ) => {
    if (item?.kind === 'chunk') {
      const chunkHash = document?.chunks?.find(
        (chunk) => chunk.id === item.chunkId,
      )?.contentHash;
      if (chunkHash !== undefined) {
        return Promise.resolve(chunkHash);
      }
    }
    if (document === undefined) {
      return undefined;
    }
    let hash = contentHashes.get(document.id);
    if (hash === undefined) {
      hash =
        document.contentHash !== undefined || document.data === undefined
          ? Promise.resolve(document.contentHash)
          : canonicalHash(document.data);
      contentHashes.set(document.id, hash);
    }
    return hash;
  };

  const guarded = async <T>(
    request: StageCacheRequest,
    action: string,
    operation: () => Promise<T>,
  ): Promise<T | undefined> => {
    try {
      return await operation();
    } catch (error) {
      request.context.signal.throwIfAborted();
      const level = error instanceof UncacheableValueError ? 'debug' : 'warn';
      request.context.logger[level](`Stage cache ${action} skipped.`, {
        reason: error instanceof Error ? error.message : String(error),
      });
      return undefined;
    }
  };

  return {
    async resolve(request, run) {
      const { stage, input, item, document, context } = request;
      if (!stageAllowsCacheWrite(stage)) {
        return { output: await run(), reused: false };
      }
      const key = await guarded(request, 'key', async () =>
        buildStageResultCacheKey({
          pipelineId: options.pipelineId,
          stage,
          stageInput: input,
          item,
          ...ownHashes.get(stage.id)!,
          contentHash: await contentHashOf(document, item),
          stagesById,
          configHashesByStageId,
        }),
      );
      if (
        key !== undefined &&
        stageAllowsCacheRead(stage, options.forcedRecompute)
      ) {
        const cached = await guarded(request, 'read', () =>
          lookupCachedStageOutput(provider, key, namespace, context),
        );
        if (cached !== undefined) {
          return { output: cached.output, reused: true };
        }
      }

      const output = await run();
      if (key !== undefined) {
        await guarded(request, 'write', () =>
          writeCachedStageOutput(
            provider,
            key,
            output === undefined ? undefined : toStrictJson(output),
            namespace,
            cacheTagsForItem(item),
            context,
          ),
        );
      }
      return { output, reused: false };
    },
  };
}
