import {
  deriveIngestDocumentId,
  isGraphIngestSourceInput,
  KnowledgeGraphConfigurationError,
  type CacheProvider,
  type GraphDocumentMetadata,
  type GraphStorageProvider,
  type KnowledgeGraphLimits,
  type ProcessingContext,
  type SourceListingEntry,
  type SourceProvider,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import type { EventBus } from '@caeher/knowledge-graph-event-system';

import { createExecutionId } from '../execution-id.js';
import {
  persistIngestedDocument,
  type GraphIngestServiceDeps,
} from '../ingest/run-graph-ingest.js';
import type { ProviderRegistry } from '../provider-registry-types.js';
import { omitKeys } from './element-evidence.js';
import {
  INGEST_BODY_METADATA_KEY,
  REMOVED_DOCUMENT_STATUS,
} from './ingest-document-keys.js';
import { resolveOrphanNodePolicy } from './orphan-node-policy.js';
import { retireDocumentEvidence } from './retire-document-evidence.js';
import type { VectorIndexServiceDeps } from '../vectors/vector-index-service.js';
import type { KnowledgeGraphPipelineConfig } from '../knowledge-graph-types.js';
import {
  fingerprintFromListing,
  fingerprintToJson,
  listingFingerprintMatches,
} from './sync-fingerprint.js';
import type {
  GraphSyncChangeKind,
  GraphSyncEntry,
  GraphSyncOptions,
  GraphSyncReport,
  GraphSyncSource,
} from './sync-types.js';

const LIST_PAGE_SIZE = 256;

export interface GraphSyncServiceDeps {
  readonly storage: GraphStorageProvider;
  readonly registry: ProviderRegistry;
  readonly events: EventBus;
  readonly limits: KnowledgeGraphLimits;
  readonly vectorIndexDeps: VectorIndexServiceDeps;
  readonly pipeline: KnowledgeGraphPipelineConfig | undefined;
  readonly createContext: (partial?: {
    readonly signal?: AbortSignal | undefined;
    readonly executionId?: string | undefined;
  }) => ProcessingContext;
}

function resolveSourceName(source: GraphSyncSource): string {
  if (typeof source === 'string') {
    return source;
  }
  if (isGraphIngestSourceInput(source)) {
    return source.source;
  }
  throw new KnowledgeGraphConfigurationError(
    'graph.sync expects a source provider name.',
  );
}

function countByChange(
  entries: readonly GraphSyncEntry[],
): Pick<
  GraphSyncReport,
  'added' | 'updated' | 'removed' | 'unchanged' | 'moved' | 'failed'
> {
  const counts = {
    added: 0,
    updated: 0,
    removed: 0,
    unchanged: 0,
    moved: 0,
    failed: 0,
  };
  for (const entry of entries) {
    switch (entry.change) {
      case 'added':
        counts.added += 1;
        break;
      case 'updated':
        counts.updated += 1;
        break;
      case 'removed':
        counts.removed += 1;
        break;
      case 'unchanged':
        counts.unchanged += 1;
        break;
      case 'moved':
        counts.moved += 1;
        break;
      case 'failed':
        counts.failed += 1;
        break;
      default: {
        const _exhaustive: never = entry.change;
        return _exhaustive;
      }
    }
  }
  return counts;
}

async function listStoredDocuments(
  storage: GraphStorageProvider,
  ctx: ProcessingContext,
  sourceName: string,
): Promise<GraphDocumentMetadata[]> {
  const records: GraphDocumentMetadata[] = [];
  let cursor: string | undefined;
  do {
    const page = await storage.listDocumentMetadata(
      {
        limit: LIST_PAGE_SIZE,
        ...(cursor === undefined ? {} : { cursor }),
      },
      ctx,
    );
    for (const item of page.items) {
      const provider = item.properties['sourceProvider'];
      if (provider === sourceName) {
        // Basta la ficha: los textos de todo el corpus no caben en memoria.
        records.push({
          ...item,
          metadata: omitKeys(item.metadata, [INGEST_BODY_METADATA_KEY]),
        });
      }
    }
    cursor = page.nextCursor;
  } while (cursor !== undefined);
  return records;
}

async function collectListing(
  provider: SourceProvider,
  ctx: ProcessingContext,
): Promise<{
  readonly entries: readonly SourceListingEntry[];
  readonly complete: boolean;
}> {
  const entries: SourceListingEntry[] = [];
  try {
    for await (const entry of provider.list(ctx)) {
      if (ctx.signal.aborted) {
        return { entries, complete: false };
      }
      entries.push(entry);
    }
    return { entries, complete: true };
  } catch {
    return { entries, complete: false };
  }
}

function originOf(
  entry: SourceListingEntry,
  sourceName: string,
): GraphSyncEntry['origin'] {
  return {
    uri: entry.uri,
    ...(entry.relativePath === undefined
      ? {}
      : { relativePath: entry.relativePath }),
    sourceProvider: sourceName,
  };
}

function isRemoved(record: GraphDocumentMetadata): boolean {
  return record.metadata['status'] === REMOVED_DOCUMENT_STATUS;
}

async function markRemoved(
  deps: GraphSyncServiceDeps,
  record: GraphDocumentMetadata,
  ctx: ProcessingContext,
  dryRun: boolean,
): Promise<GraphSyncEntry> {
  const uri =
    typeof record.properties['originUri'] === 'string'
      ? record.properties['originUri']
      : record.documentId;
  const origin = {
    uri,
    ...(typeof record.properties['relativePath'] === 'string'
      ? { relativePath: record.properties['relativePath'] }
      : {}),
    ...(typeof record.properties['sourceProvider'] === 'string'
      ? { sourceProvider: record.properties['sourceProvider'] }
      : {}),
  };
  if (!dryRun && !isRemoved(record)) {
    const [full] = await deps.storage.getDocumentMetadata(
      [record.documentId],
      ctx,
    );
    await deps.storage.upsertDocumentMetadata(
      [
        {
          documentId: record.documentId,
          ...(record.title === undefined ? {} : { title: record.title }),
          ...(record.mimeType === undefined
            ? {}
            : { mimeType: record.mimeType }),
          ...(record.byteLength === undefined
            ? {}
            : { byteLength: record.byteLength }),
          ...(record.checksum === undefined
            ? {}
            : { checksum: record.checksum }),
          properties: record.properties,
          metadata: {
            ...(full ?? record).metadata,
            status: REMOVED_DOCUMENT_STATUS,
          },
          updatedAt: new Date().toISOString(),
        },
      ],
      ctx,
    );
    deps.events.emit('document:removed', {
      document: {
        id: record.documentId,
        uri,
        ...(record.title === undefined ? {} : { title: record.title }),
        metadata: {
          status: REMOVED_DOCUMENT_STATUS,
          ...(record.checksum === undefined
            ? {}
            : { checksum: record.checksum }),
        },
      },
    });
  }
  return {
    documentId: record.documentId,
    origin,
    change: 'removed',
    ...(record.checksum === undefined ? {} : { checksum: record.checksum }),
  };
}

/**
 * Un documento movido conserva su id, derivado de la ruta antigua. Si después
 * aparece otro archivo en esa ruta necesita un id distinto.
 */
async function availableDocumentId(
  listedId: string,
  uri: string,
  ctx: ProcessingContext,
  stored: readonly GraphDocumentMetadata[],
  claimed: ReadonlySet<string>,
): Promise<string> {
  const taken = new Set([
    ...claimed,
    ...stored
      .filter(
        (record) =>
          !isRemoved(record) && record.properties['originUri'] !== uri,
      )
      .map((record) => record.documentId),
  ]);
  let candidate = listedId;
  for (let attempt = 2; taken.has(candidate); attempt += 1) {
    candidate = await deriveIngestDocumentId(
      ctx.workspace.root,
      `${uri}#${String(attempt)}`,
    );
  }
  return candidate;
}

export async function runGraphSync(
  deps: GraphSyncServiceDeps,
  source: GraphSyncSource,
  options?: GraphSyncOptions,
): Promise<GraphSyncReport> {
  const sourceName = resolveSourceName(source);
  const executionId = options?.executionId ?? createExecutionId('sync');
  const ctx = deps.createContext({
    executionId,
    ...(options?.signal === undefined ? {} : { signal: options.signal }),
  });
  const dryRun = options?.dryRun === true;
  const provider = deps.registry.get('source', sourceName) as SourceProvider;
  const ingestDeps: GraphIngestServiceDeps = {
    storage: deps.storage,
    registry: deps.registry,
    events: deps.events,
    limits: deps.limits,
    createContext: deps.createContext,
  };

  const stored = await listStoredDocuments(deps.storage, ctx, sourceName);
  const activeStored = stored.filter((record) => !isRemoved(record));
  const { entries: listing, complete: listingComplete } = await collectListing(
    provider,
    ctx,
  );

  const listedUris = new Set(listing.map((entry) => entry.uri));
  const storedByUri = new Map<string, GraphDocumentMetadata>();
  const storedByChecksum = new Map<string, GraphDocumentMetadata[]>();
  for (const record of activeStored) {
    const uri =
      typeof record.properties['originUri'] === 'string'
        ? record.properties['originUri']
        : undefined;
    if (uri !== undefined) {
      storedByUri.set(uri, record);
    }
    if (record.checksum !== undefined) {
      const sameContent = storedByChecksum.get(record.checksum) ?? [];
      sameContent.push(record);
      storedByChecksum.set(record.checksum, sameContent);
    }
  }

  const claimed = new Set<string>();
  const results: GraphSyncEntry[] = [];

  for (const entry of listing) {
    if (ctx.signal.aborted) {
      break;
    }
    try {
      const fingerprint = fingerprintFromListing(entry);
      const fingerprintJson = fingerprintToJson(fingerprint);
      const origin = originOf(entry, sourceName);
      const listedId = await deriveIngestDocumentId(
        ctx.workspace.root,
        entry.uri,
      );
      const byUri = storedByUri.get(entry.uri);

      if (byUri !== undefined && listingFingerprintMatches(entry, byUri)) {
        claimed.add(byUri.documentId);
        results.push({
          documentId: byUri.documentId,
          origin,
          change: 'unchanged',
          ...(byUri.checksum === undefined ? {} : { checksum: byUri.checksum }),
        });
        continue;
      }

      const payload = await provider.read(entry, ctx);
      const checksum = payload.checksum;
      // Con el listado a medias no se sabe si el original sigue en su sitio.
      const movedFrom =
        byUri === undefined && listingComplete
          ? storedByChecksum.get(checksum)?.find((record) => {
              const uri = record.properties['originUri'];
              return (
                !claimed.has(record.documentId) &&
                !(typeof uri === 'string' && listedUris.has(uri))
              );
            })
          : undefined;

      let change: GraphSyncChangeKind;
      let documentId = listedId;
      if (movedFrom !== undefined) {
        change = 'moved';
        documentId = movedFrom.documentId;
      } else if (byUri === undefined) {
        change = 'added';
        documentId = await availableDocumentId(
          listedId,
          entry.uri,
          ctx,
          stored,
          claimed,
        );
      } else if (byUri.checksum === checksum) {
        change = 'unchanged';
        documentId = byUri.documentId;
      } else {
        change = 'updated';
        documentId = byUri.documentId;
      }

      claimed.add(documentId);
      if (!dryRun && change !== 'unchanged') {
        await persistIngestedDocument(
          ingestDeps,
          {
            ...payload,
            origin,
            checksum,
          },
          ctx,
          {
            documentId,
            fingerprint: fingerprintJson,
            forceStatus:
              change === 'moved'
                ? 'updated'
                : change === 'added'
                  ? 'ingested'
                  : undefined,
          },
        );
      } else if (!dryRun && change === 'unchanged') {
        await persistIngestedDocument(
          ingestDeps,
          { ...payload, origin, checksum },
          ctx,
          {
            documentId,
            fingerprint: fingerprintJson,
            emitEvents: false,
          },
        );
      }

      results.push({
        documentId,
        origin,
        change,
        checksum,
        ...(movedFrom === undefined
          ? {}
          : { previousDocumentId: movedFrom.documentId }),
      });
    } catch (error) {
      const documentId = await deriveIngestDocumentId(
        ctx.workspace.root,
        entry.uri,
      );
      const existing = storedByUri.get(entry.uri);
      claimed.add(documentId);
      if (existing !== undefined) {
        claimed.add(existing.documentId);
      }
      results.push({
        documentId,
        origin: originOf(entry, sourceName),
        change: 'failed',
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const removedIds: string[] = [];
  if (listingComplete && !ctx.signal.aborted) {
    for (const record of activeStored) {
      if (claimed.has(record.documentId)) {
        continue;
      }
      results.push(await markRemoved(deps, record, ctx, dryRun));
      if (!dryRun) {
        removedIds.push(record.documentId);
      }
    }
  }

  if (removedIds.length > 0) {
    const cache =
      deps.registry.list('cache').length === 0
        ? undefined
        : (deps.registry.get('cache') as CacheProvider);
    const vectorStorage =
      deps.registry.list('vector-storage').length === 0
        ? undefined
        : (deps.registry.get('vector-storage') as VectorStorageProvider);
    await retireDocumentEvidence(
      {
        storage: deps.storage,
        events: deps.events,
        limits: deps.limits,
        ctx,
        ...(cache === undefined ? {} : { cache }),
        ...(vectorStorage === undefined ? {} : { vectorStorage }),
        vectorIndexDeps: deps.vectorIndexDeps,
        extraVectorCollections: deps.pipeline?.vectorCollections ?? [],
      },
      removedIds,
      {
        orphanNodes: resolveOrphanNodePolicy(
          options?.orphanNodes ?? deps.pipeline?.orphanNodes,
        ),
        engine: deps.pipeline?.relationships,
      },
    );
  }

  return {
    dryRun,
    listingComplete,
    ...countByChange(results),
    entries: results,
  };
}
