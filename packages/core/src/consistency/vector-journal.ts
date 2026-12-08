import type {
  GraphStorageProvider,
  ProcessingContext,
  VectorCollectionVectorSpace,
} from '@caeher/knowledge-graph-contracts';
import {
  normalizeGraphMetadataInput,
  type GraphMetadata,
  type GraphMetadataInput,
  type JsonObject,
  type JsonValue,
} from '@caeher/knowledge-graph-graph-model';

import { updateGraphMetadata } from './update-graph-metadata.js';

/** Clave reservada en las propiedades de los metadatos del grafo. */
export const VECTOR_INDEX_METADATA_KEY = 'vectorIndex';

/** A partir de aquí se anota una revisión completa en lugar de cada id. */
export const MAX_PENDING_VECTOR_IDS = 10_000;

/** Ids por revisar, o `all` si hay que comparar el índice completo. */
export type PendingVectors = readonly string[] | 'all';

export interface ActiveVectorIndex {
  readonly collection: string;
  readonly vectorSpace: VectorCollectionVectorSpace;
}

/**
 * Estado del índice vectorial guardado en el propio grafo. Un id pendiente no dice qué
 * operación falta: al revisarlo, su vector debe existir si el nodo existe y faltar si no.
 * Por eso puede anotarse antes de escribir el grafo y revisarse más de una vez.
 */
export interface VectorJournal {
  readonly active?: ActiveVectorIndex | undefined;
  readonly pending: PendingVectors;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseVectorJournal(
  metadata: Pick<GraphMetadata, 'properties'> | null,
): VectorJournal {
  const raw = metadata?.properties[VECTOR_INDEX_METADATA_KEY];
  if (!isRecord(raw)) {
    return { pending: [] };
  }
  const pending = raw['pending'];
  const active = raw['active'];
  return {
    pending:
      pending === 'all'
        ? 'all'
        : Array.isArray(pending)
          ? pending.filter((id): id is string => typeof id === 'string')
          : [],
    ...(isRecord(active) &&
    typeof active['collection'] === 'string' &&
    isRecord(active['vectorSpace'])
      ? { active: active as unknown as ActiveVectorIndex }
      : {}),
  };
}

/** Sustituye el registro y conserva el resto de los metadatos, incluida su fecha. */
export function withVectorJournal(
  metadata: GraphMetadata | null,
  journal: VectorJournal,
): GraphMetadataInput {
  const normalized = normalizeGraphMetadataInput(
    metadata ?? undefined,
    metadata === null ? undefined : { now: metadata.updatedAt },
  );
  const properties: Record<string, JsonValue> = {};
  for (const [key, value] of Object.entries(normalized.properties)) {
    if (key !== VECTOR_INDEX_METADATA_KEY && value !== undefined) {
      properties[key] = value;
    }
  }
  const state = {
    ...(journal.active === undefined
      ? {}
      : { active: journal.active as unknown as JsonObject }),
    ...(journal.pending.length === 0 ? {} : { pending: journal.pending }),
  };
  if (Object.keys(state).length > 0) {
    properties[VECTOR_INDEX_METADATA_KEY] = state as unknown as JsonObject;
  }
  return { ...normalized, properties };
}

/** El registro describe este almacenamiento: no viaja en una exportación. */
export function withoutVectorJournal(metadata: GraphMetadata): GraphMetadata {
  return metadata.properties[VECTOR_INDEX_METADATA_KEY] === undefined
    ? metadata
    : (withVectorJournal(metadata, { pending: [] }) as GraphMetadata);
}

export function addPendingVectors(
  journal: VectorJournal,
  ids: readonly string[],
): VectorJournal {
  if (journal.pending === 'all') {
    return journal;
  }
  const pending = [...new Set([...journal.pending, ...ids])];
  return {
    ...journal,
    pending: pending.length > MAX_PENDING_VECTOR_IDS ? 'all' : pending,
  };
}

export async function loadVectorJournal(
  storage: GraphStorageProvider,
  ctx: ProcessingContext,
): Promise<VectorJournal> {
  return parseVectorJournal(await storage.getGraphMetadata(ctx));
}

/** Anota los ids antes de cambiar el grafo: un corte posterior no los pierde. */
export async function recordPendingVectors(
  storage: GraphStorageProvider,
  ids: readonly string[],
  ctx: ProcessingContext,
): Promise<void> {
  if (ids.length === 0) {
    return;
  }
  await updateGraphMetadata(storage, ctx, (metadata) => {
    const journal = parseVectorJournal(metadata);
    const next = addPendingVectors(journal, ids);
    return next.pending.length === journal.pending.length &&
      next.pending !== 'all'
      ? undefined
      : withVectorJournal(metadata, next);
  });
}

/** Con `all`, da por revisado el índice completo. */
export async function clearPendingVectors(
  storage: GraphStorageProvider,
  ids: PendingVectors,
  ctx: ProcessingContext,
): Promise<void> {
  if (ids.length === 0) {
    return;
  }
  const done = new Set(ids === 'all' ? [] : ids);
  await updateGraphMetadata(storage, ctx, (metadata) => {
    const journal = parseVectorJournal(metadata);
    if (journal.pending.length === 0) {
      return undefined;
    }
    if (ids === 'all') {
      return withVectorJournal(metadata, { ...journal, pending: [] });
    }
    if (journal.pending === 'all') {
      return undefined;
    }
    return withVectorJournal(metadata, {
      ...journal,
      pending: journal.pending.filter((id) => !done.has(id)),
    });
  });
}

export async function saveActiveVectorIndex(
  storage: GraphStorageProvider,
  active: ActiveVectorIndex,
  ctx: ProcessingContext,
): Promise<void> {
  await updateGraphMetadata(storage, ctx, (metadata) => {
    const journal = parseVectorJournal(metadata);
    return journal.active?.collection === active.collection
      ? undefined
      : withVectorJournal(metadata, { ...journal, active });
  });
}
