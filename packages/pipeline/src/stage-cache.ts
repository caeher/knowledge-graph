import {
  estimateCacheValueSizeBytes,
  serializeForJson,
  stringifyForJson,
  type CacheProvider,
  type CacheSetOptions,
  type JsonValue,
  type ProcessingContext,
  type ProviderResolver,
} from '@knowledge-graph/contracts';

import { sha256Hex } from './digest.js';
import type {
  AnyStageDefinition,
  StageItemContext,
  StageInputBag,
} from './types.js';

export const PIPELINE_STAGE_CACHE_NAMESPACE = 'pipeline-stage' as const;

const DOCUMENT_TAG_PREFIX = 'pipeline-document:' as const;

export function pipelineDocumentCacheTag(documentId: string): string {
  return `${DOCUMENT_TAG_PREFIX}${documentId}`;
}

/** Etapas que deben recomputarse (sin lectura de caché) por `forceExecution`. */
export function collectForcedRecomputeStageIds(
  stages: readonly AnyStageDefinition[],
  forceExecution: boolean | { readonly fromStageId: string } | undefined,
): ReadonlySet<string> {
  if (forceExecution === true) {
    return new Set(stages.map((stage) => stage.id));
  }
  if (
    forceExecution === undefined ||
    forceExecution === false ||
    typeof forceExecution !== 'object'
  ) {
    return new Set();
  }

  const dependents = new Map<string, string[]>();
  for (const stage of stages) {
    dependents.set(stage.id, []);
  }
  for (const stage of stages) {
    for (const dependency of stage.dependsOn ?? []) {
      dependents.get(dependency)?.push(stage.id);
    }
  }

  const forced = new Set<string>();
  const queue = [forceExecution.fromStageId];
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || forced.has(current)) {
      continue;
    }
    forced.add(current);
    for (const next of dependents.get(current) ?? []) {
      queue.push(next);
    }
  }
  return forced;
}

export async function hashProvidersForStage(
  stage: AnyStageDefinition,
  providers: ProviderResolver,
): Promise<string> {
  const requirements = [...(stage.requiresProviders ?? [])].sort(
    (left, right) => {
      const kind = left.kind.localeCompare(right.kind);
      if (kind !== 0) {
        return kind;
      }
      return (left.name ?? '').localeCompare(right.name ?? '');
    },
  );

  const entries: JsonValue[] = requirements.map((requirement) => {
    const provider = providers.resolve(requirement.kind, requirement.name);
    return {
      kind: requirement.kind,
      requestedName: requirement.name ?? null,
      providerName: provider.name,
      providerVersion: provider.version,
    };
  });

  return sha256Hex(stringifyForJson(entries));
}

export async function hashStageCacheConfig(
  stage: AnyStageDefinition,
): Promise<string> {
  return sha256Hex(stringifyForJson(stage.cacheConfig ?? null));
}

function itemCacheSuffix(item: StageItemContext | undefined): string {
  if (item === undefined) {
    return 'global';
  }
  switch (item.kind) {
    case 'document':
      return `document:${item.documentId}`;
    case 'chunk':
      return `document:${item.documentId}:chunk:${item.chunkId}`;
    default: {
      const _exhaustive: never = item;
      return _exhaustive;
    }
  }
}

export async function hashStageDependencyInputs(
  stage: AnyStageDefinition,
  stageInput: StageInputBag,
  stagesById: ReadonlyMap<string, AnyStageDefinition>,
  configHashesByStageId: ReadonlyMap<string, string>,
): Promise<string> {
  const parts = (stage.dependsOn ?? []).map((dependencyId) => {
    const dependency = stagesById.get(dependencyId);
    return {
      stageId: dependencyId,
      stageVersion: dependency?.version ?? '',
      configHash: configHashesByStageId.get(dependencyId) ?? '',
      output: stageInput[dependencyId] ?? null,
    };
  });
  return sha256Hex(stringifyForJson(parts));
}

export async function buildStageResultCacheKey(input: {
  readonly pipelineId: string;
  readonly stage: AnyStageDefinition;
  readonly stageInput: StageInputBag;
  readonly item: StageItemContext | undefined;
  readonly providersHash: string;
  readonly configHash: string;
  readonly stagesById: ReadonlyMap<string, AnyStageDefinition>;
  readonly configHashesByStageId: ReadonlyMap<string, string>;
}): Promise<string> {
  const inputHash = await hashStageDependencyInputs(
    input.stage,
    input.stageInput,
    input.stagesById,
    input.configHashesByStageId,
  );
  const payload = {
    pipelineId: input.pipelineId,
    stageId: input.stage.id,
    stageVersion: input.stage.version,
    item: itemCacheSuffix(input.item),
    inputHash,
    providersHash: input.providersHash,
    configHash: input.configHash,
  };
  return sha256Hex(stringifyForJson(payload));
}

export function cacheTagsForItem(
  item: StageItemContext | undefined,
): readonly string[] {
  if (item === undefined) {
    return [];
  }
  return [pipelineDocumentCacheTag(item.documentId)];
}

export async function readCachedStageOutput(
  provider: CacheProvider,
  key: string,
  namespace: string,
  ctx: ProcessingContext,
): Promise<unknown | undefined> {
  const cached = await provider.get(key, { namespace }, ctx);
  return cached;
}

export async function writeCachedStageOutput(
  provider: CacheProvider,
  key: string,
  value: unknown,
  namespace: string,
  tags: readonly string[],
  ctx: ProcessingContext,
): Promise<void> {
  const serialized = serializeForJson(value);
  const setOptions: CacheSetOptions = {
    namespace,
    tags,
    approximateSizeBytes: estimateCacheValueSizeBytes(serialized),
  };
  await provider.set(key, serialized, setOptions, ctx);
}

export function stageAllowsCacheRead(
  stage: AnyStageDefinition,
  forcedRecompute: ReadonlySet<string>,
): boolean {
  if (stage.storable === false) {
    return false;
  }
  return !forcedRecompute.has(stage.id);
}

export function stageAllowsCacheWrite(stage: AnyStageDefinition): boolean {
  return stage.storable !== false;
}
