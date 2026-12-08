import {
  type CacheProvider,
  type CacheValue,
  type ProcessingContext,
  type VectorCollectionVectorSpace,
} from '@caeher/knowledge-graph-contracts';

import type {
  VectorIndexWorkspaceState,
  VectorReindexPendingState,
} from './vector-index-types.js';

const STATE_CACHE_KEY = 'workspace-state';
const STATE_CACHE_NAMESPACE = 'vector-index';

/** Respaldo por instancia: dos grafos con el mismo workspace no comparten estado. */
const memoryByOwner = new WeakMap<
  object,
  Map<string, VectorIndexWorkspaceState>
>();

function memoryFor(owner: object): Map<string, VectorIndexWorkspaceState> {
  let memory = memoryByOwner.get(owner);
  if (memory === undefined) {
    memory = new Map();
    memoryByOwner.set(owner, memory);
  }
  return memory;
}

function workspaceKey(ctx: ProcessingContext): string {
  return ctx.workspace.root;
}

function parseState(
  value: CacheValue | undefined,
): VectorIndexWorkspaceState | undefined {
  if (value === undefined || value === null || typeof value !== 'object') {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const activeCollection = record['activeCollection'];
  const activeVectorSpace = record['activeVectorSpace'];
  if (
    typeof activeCollection !== 'string' ||
    activeVectorSpace === undefined ||
    typeof activeVectorSpace !== 'object'
  ) {
    return undefined;
  }
  const pending = record['pendingReindex'];
  let pendingReindex: VectorReindexPendingState | undefined;
  if (
    pending !== undefined &&
    pending !== null &&
    typeof pending === 'object'
  ) {
    const pendingRecord = pending as Record<string, unknown>;
    pendingReindex = {
      reindexId: String(pendingRecord['reindexId']),
      stagingCollection: String(pendingRecord['stagingCollection']),
      targetCollection: String(pendingRecord['targetCollection']),
      targetVectorSpace: pendingRecord[
        'targetVectorSpace'
      ] as VectorCollectionVectorSpace,
      processedIds: Array.isArray(pendingRecord['processedIds'])
        ? pendingRecord['processedIds'].map((id) => String(id))
        : [],
      totalItems: Number(pendingRecord['totalItems']),
    };
  }
  return {
    activeCollection,
    activeVectorSpace: activeVectorSpace as VectorCollectionVectorSpace,
    ...(pendingReindex !== undefined ? { pendingReindex } : {}),
  };
}

function serializeState(state: VectorIndexWorkspaceState): CacheValue {
  return state as unknown as CacheValue;
}

export async function loadVectorIndexWorkspaceState(
  cache: CacheProvider | undefined,
  ctx: ProcessingContext,
  owner: object | undefined = cache,
): Promise<VectorIndexWorkspaceState | undefined> {
  const key = workspaceKey(ctx);
  const memory = owner === undefined ? undefined : memoryFor(owner);
  if (cache !== undefined) {
    const cached = await cache.get(
      STATE_CACHE_KEY,
      { namespace: STATE_CACHE_NAMESPACE },
      ctx,
    );
    const parsed = parseState(cached);
    if (parsed !== undefined) {
      memory?.set(key, parsed);
      return parsed;
    }
  }
  return memory?.get(key);
}

export async function saveVectorIndexWorkspaceState(
  cache: CacheProvider | undefined,
  ctx: ProcessingContext,
  state: VectorIndexWorkspaceState,
  owner: object | undefined = cache,
): Promise<void> {
  if (owner !== undefined) {
    memoryFor(owner).set(workspaceKey(ctx), state);
  }
  if (cache === undefined) {
    return;
  }
  await cache.set(
    STATE_CACHE_KEY,
    serializeState(state),
    { namespace: STATE_CACHE_NAMESPACE },
    ctx,
  );
}
