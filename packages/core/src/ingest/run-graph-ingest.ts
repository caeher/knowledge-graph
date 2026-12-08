import {
  assertPropertyLengthWithinLimit,
  KnowledgeGraphConfigurationError,
  deriveIngestDocumentId,
  isAsyncIterableIngestDocuments,
  isGraphIngestSourceInput,
  isGraphInlineDocumentInput,
  isIngestDocumentInput,
  mimeTypeFromIngestType,
  type GraphDocumentMetadata,
  type GraphIngestInput,
  type GraphIngestOptions,
  type GraphIngestReport,
  type GraphIngestReportEntry,
  type GraphInlineDocumentInput,
  type GraphStorageProvider,
  type IngestDocumentInput,
  type IngestDocumentStatus,
  type KnowledgeGraphLimits,
  type ProcessingContext,
  type SourceDocumentPayload,
  type SourceListingEntry,
  type SourceProvider,
} from '@caeher/knowledge-graph-contracts';
import type { EventBus } from '@caeher/knowledge-graph-event-system';
import {
  sha256Hex,
  type JsonObject,
} from '@caeher/knowledge-graph-graph-model';

import {
  INGEST_BODY_METADATA_KEY,
  INGEST_TYPE_METADATA_KEY,
  INLINE_DOCUMENT_URI_PREFIX,
  LAST_BUILT_CHECKSUM_METADATA_KEY,
  SOURCE_FINGERPRINT_METADATA_KEY,
  STREAM_BUILD_METADATA_KEY,
} from '../graph-builder/ingest-document-keys.js';
import {
  fingerprintFromListing,
  fingerprintToJson,
} from '../graph-builder/sync-fingerprint.js';
import type { ProviderRegistry } from '../provider-registry-types.js';

const textEncoder = new TextEncoder();

/** El contenido binario llega como latin1: un carácter por byte. */
function contentByteLength(document: {
  readonly content: string;
  readonly encoding?: string | undefined;
}): number {
  return document.encoding === 'binary'
    ? document.content.length
    : textEncoder.encode(document.content).length;
}

export interface GraphIngestServiceDeps {
  readonly storage: GraphStorageProvider;
  readonly registry: ProviderRegistry;
  readonly events: EventBus;
  readonly limits: KnowledgeGraphLimits;
  readonly createContext: (partial?: GraphIngestOptions) => ProcessingContext;
}

async function documentChecksum(content: string): Promise<string> {
  return sha256Hex(content);
}

function countByStatus(
  entries: readonly GraphIngestReportEntry[],
): Pick<
  GraphIngestReport,
  'ingested' | 'updated' | 'unchanged' | 'skipped' | 'failed'
> {
  let ingested = 0;
  let updated = 0;
  let unchanged = 0;
  let skipped = 0;
  let failed = 0;
  for (const entry of entries) {
    switch (entry.status) {
      case 'ingested':
        ingested += 1;
        break;
      case 'updated':
        updated += 1;
        break;
      case 'unchanged':
        unchanged += 1;
        break;
      case 'skipped':
        skipped += 1;
        break;
      case 'failed':
        failed += 1;
        break;
      default: {
        const _exhaustive: never = entry.status;
        return _exhaustive;
      }
    }
  }
  return { ingested, updated, unchanged, skipped, failed };
}

function buildReport(
  entries: readonly GraphIngestReportEntry[],
): GraphIngestReport {
  return {
    ...countByStatus(entries),
    entries,
  };
}

function resolveStatusFromPrior(
  prior: GraphDocumentMetadata | undefined,
  checksum: string,
): IngestDocumentStatus {
  if (prior === undefined) {
    return 'ingested';
  }
  if (prior.checksum === checksum) {
    return 'unchanged';
  }
  return 'updated';
}

export async function persistIngestedDocument(
  deps: GraphIngestServiceDeps,
  payload: SourceDocumentPayload | IngestDocumentInput,
  ctx: ProcessingContext,
  options?: {
    readonly documentId?: string | undefined;
    readonly ingestType?: string | undefined;
    readonly fingerprint?: JsonObject | undefined;
    readonly forceStatus?: IngestDocumentStatus | undefined;
    readonly emitEvents?: boolean | undefined;
  },
): Promise<GraphIngestReportEntry> {
  const byteLength = payload.byteLength ?? contentByteLength(payload);
  const checksum =
    payload.checksum ?? (await documentChecksum(payload.content));
  const documentId =
    options?.documentId ??
    (await deriveIngestDocumentId(ctx.workspace.root, payload.origin.uri));
  const [prior] = await deps.storage.getDocumentMetadata([documentId], ctx);
  const resolvedStatus =
    options?.forceStatus ?? resolveStatusFromPrior(prior, checksum);
  const lastBuiltChecksum =
    typeof prior?.metadata[LAST_BUILT_CHECKSUM_METADATA_KEY] === 'string'
      ? prior.metadata[LAST_BUILT_CHECKSUM_METADATA_KEY]
      : undefined;
  const priorFingerprint = prior?.metadata[SOURCE_FINGERPRINT_METADATA_KEY];
  const fingerprint =
    options?.fingerprint ??
    (priorFingerprint !== null &&
    typeof priorFingerprint === 'object' &&
    !Array.isArray(priorFingerprint)
      ? priorFingerprint
      : undefined);
  const priorIngestType = prior?.metadata[INGEST_TYPE_METADATA_KEY];
  const ingestType =
    options?.ingestType ??
    (typeof priorIngestType === 'string' ? priorIngestType : undefined);

  const title =
    payload.title ??
    payload.origin.relativePath?.split('/').pop() ??
    payload.origin.uri;

  const originUriLength = payload.origin.uri.length;
  assertPropertyLengthWithinLimit('origin.uri', originUriLength, deps.limits);
  if (payload.origin.relativePath !== undefined) {
    assertPropertyLengthWithinLimit(
      'origin.relativePath',
      payload.origin.relativePath.length,
      deps.limits,
    );
  }

  const now = new Date().toISOString();
  const eventName =
    resolvedStatus === 'ingested' ? 'document:added' : 'document:updated';

  const shouldWrite =
    resolvedStatus !== 'unchanged' || options?.fingerprint !== undefined;
  if (shouldWrite) {
    await deps.storage.upsertDocumentMetadata(
      [
        {
          documentId,
          title,
          mimeType: payload.mimeType,
          byteLength,
          checksum,
          properties: {
            originUri: payload.origin.uri,
            ...(payload.origin.relativePath !== undefined
              ? { relativePath: payload.origin.relativePath }
              : {}),
            ...(payload.origin.sourceProvider !== undefined
              ? { sourceProvider: payload.origin.sourceProvider }
              : {}),
          },
          metadata: {
            status: resolvedStatus,
            [INGEST_BODY_METADATA_KEY]: payload.content,
            ...(payload.encoding !== undefined
              ? { encoding: payload.encoding }
              : {}),
            ...(ingestType === undefined
              ? {}
              : { [INGEST_TYPE_METADATA_KEY]: ingestType }),
            ...(fingerprint === undefined
              ? {}
              : { [SOURCE_FINGERPRINT_METADATA_KEY]: fingerprint }),
            ...(lastBuiltChecksum === undefined
              ? {}
              : { [LAST_BUILT_CHECKSUM_METADATA_KEY]: lastBuiltChecksum }),
            // Incluye el hash del contenido: con otro texto deja de valer.
            ...(prior?.metadata[STREAM_BUILD_METADATA_KEY] === undefined
              ? {}
              : {
                  [STREAM_BUILD_METADATA_KEY]:
                    prior.metadata[STREAM_BUILD_METADATA_KEY],
                }),
          },
          updatedAt: now,
        },
      ],
      ctx,
    );

    if (options?.emitEvents === false || resolvedStatus === 'unchanged') {
      return {
        documentId,
        origin: payload.origin,
        checksum,
        status: resolvedStatus,
      };
    }

    deps.events.emit(eventName, {
      document: {
        id: documentId,
        uri: payload.origin.uri,
        title,
        metadata: {
          checksum,
          status: resolvedStatus,
          ...(payload.origin.relativePath !== undefined
            ? { relativePath: payload.origin.relativePath }
            : {}),
        },
      },
    });
  }

  return {
    documentId,
    origin: payload.origin,
    checksum,
    status: resolvedStatus,
  };
}

/** Aísla el fallo de un documento para que el resto del lote continúe. */
async function ingestDocumentIsolated(
  deps: GraphIngestServiceDeps,
  input: IngestDocumentInput,
  ctx: ProcessingContext,
): Promise<GraphIngestReportEntry> {
  try {
    return await ingestDocumentInput(deps, input, ctx);
  } catch (error) {
    return {
      documentId: await deriveIngestDocumentId(
        ctx.workspace.root,
        input.origin.uri,
      ),
      origin: input.origin,
      status: 'failed',
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

async function ingestInlineDocument(
  deps: GraphIngestServiceDeps,
  input: GraphInlineDocumentInput,
  ctx: ProcessingContext,
): Promise<GraphIngestReportEntry> {
  const origin = input.origin ?? {
    uri: `${INLINE_DOCUMENT_URI_PREFIX}${input.id}`,
  };
  return ingestDocumentInput(
    deps,
    {
      content: input.content,
      origin,
      mimeType: input.mimeType ?? mimeTypeFromIngestType(input.type),
      ...(input.title === undefined ? {} : { title: input.title }),
      ...(input.encoding === undefined ? {} : { encoding: input.encoding }),
    },
    ctx,
    { documentId: input.id, ingestType: input.type },
  );
}

async function ingestDocumentInput(
  deps: GraphIngestServiceDeps,
  input: IngestDocumentInput,
  ctx: ProcessingContext,
  persistOptions?: {
    readonly documentId?: string | undefined;
    readonly ingestType?: string | undefined;
  },
): Promise<GraphIngestReportEntry> {
  const byteLength = Math.max(input.byteLength ?? 0, contentByteLength(input));
  if (byteLength > deps.limits.maxDocumentBytes) {
    const documentId =
      persistOptions?.documentId ??
      (await deriveIngestDocumentId(ctx.workspace.root, input.origin.uri));
    return {
      documentId,
      origin: input.origin,
      status: 'skipped',
      reason: `Document size ${String(byteLength)} exceeds maxDocumentBytes (${String(deps.limits.maxDocumentBytes)}).`,
    };
  }

  const mimeType = input.mimeType ?? 'text/plain';
  const payload: SourceDocumentPayload = {
    content: input.content,
    mimeType,
    byteLength,
    checksum: input.checksum ?? (await documentChecksum(input.content)),
    origin: input.origin,
    ...(input.modifiedAt !== undefined ? { modifiedAt: input.modifiedAt } : {}),
    ...(input.encoding !== undefined ? { encoding: input.encoding } : {}),
    ...(input.title !== undefined ? { title: input.title } : {}),
  };
  return persistIngestedDocument(deps, payload, ctx, persistOptions);
}

async function ingestListingEntry(
  deps: GraphIngestServiceDeps,
  provider: SourceProvider,
  entry: SourceListingEntry,
  ctx: ProcessingContext,
  fingerprint?: JsonObject | undefined,
): Promise<GraphIngestReportEntry> {
  if (entry.skipped !== undefined) {
    const documentId = await deriveIngestDocumentId(
      ctx.workspace.root,
      entry.uri,
    );
    return {
      documentId,
      origin: {
        uri: entry.uri,
        ...(entry.relativePath !== undefined
          ? { relativePath: entry.relativePath }
          : {}),
        sourceProvider: provider.name,
      },
      status: 'skipped',
      reason: entry.skipped.reason,
    };
  }

  if (
    entry.byteLength !== undefined &&
    entry.byteLength > deps.limits.maxDocumentBytes
  ) {
    const documentId = await deriveIngestDocumentId(
      ctx.workspace.root,
      entry.uri,
    );
    return {
      documentId,
      origin: {
        uri: entry.uri,
        ...(entry.relativePath !== undefined
          ? { relativePath: entry.relativePath }
          : {}),
        sourceProvider: provider.name,
      },
      ...(entry.checksum !== undefined ? { checksum: entry.checksum } : {}),
      status: 'skipped',
      reason: `Document size ${String(entry.byteLength)} exceeds maxDocumentBytes (${String(deps.limits.maxDocumentBytes)}).`,
    };
  }

  try {
    const payload = await provider.read(entry, ctx);
    // El listado puede no declarar tamaño o quedarse desactualizado.
    const byteLength = Math.max(
      payload.byteLength ?? 0,
      contentByteLength(payload),
    );
    if (byteLength > deps.limits.maxDocumentBytes) {
      return {
        documentId: await deriveIngestDocumentId(ctx.workspace.root, entry.uri),
        origin: payload.origin,
        status: 'skipped',
        reason: `Document size ${String(byteLength)} exceeds maxDocumentBytes (${String(deps.limits.maxDocumentBytes)}).`,
      };
    }
    return await persistIngestedDocument(deps, payload, ctx, { fingerprint });
  } catch (error) {
    const documentId = await deriveIngestDocumentId(
      ctx.workspace.root,
      entry.uri,
    );
    return {
      documentId,
      origin: {
        uri: entry.uri,
        ...(entry.relativePath !== undefined
          ? { relativePath: entry.relativePath }
          : {}),
        sourceProvider: provider.name,
      },
      status: 'failed',
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

export interface IterateGraphIngestOptions {
  /** Omite la lectura de una entrada del listado si devuelve su documento. */
  readonly skipListed?:
    | ((
        entry: SourceListingEntry,
        documentId: string,
      ) => Promise<GraphIngestReportEntry | undefined>)
    | undefined;
}

async function* ingestFromSourceProvider(
  deps: GraphIngestServiceDeps,
  provider: SourceProvider,
  ctx: ProcessingContext,
  { skipListed }: IterateGraphIngestOptions,
): AsyncGenerator<GraphIngestReportEntry> {
  for await (const listing of provider.list(ctx)) {
    if (ctx.signal.aborted) {
      return;
    }
    const skipped =
      skipListed === undefined || listing.skipped !== undefined
        ? undefined
        : await skipListed(
            listing,
            await deriveIngestDocumentId(ctx.workspace.root, listing.uri),
          );
    yield (
      skipped ??
      (await ingestListingEntry(
        deps,
        provider,
        listing,
        ctx,
        skipListed === undefined
          ? undefined
          : fingerprintToJson(fingerprintFromListing(listing)),
      ))
    );
  }
}

/** Incorpora los documentos de uno en uno, al ritmo de quien consume las entradas. */
export async function* iterateGraphIngest(
  deps: GraphIngestServiceDeps,
  input: GraphIngestInput,
  ctx: ProcessingContext,
  options: IterateGraphIngestOptions = {},
): AsyncGenerator<GraphIngestReportEntry> {
  if (isGraphIngestSourceInput(input)) {
    const provider = deps.registry.get(
      'source',
      input.source,
    ) as SourceProvider;
    yield* ingestFromSourceProvider(deps, provider, ctx, options);
    return;
  }

  if (Array.isArray(input) || isAsyncIterableIngestDocuments(input)) {
    for await (const document of input as AsyncIterable<IngestDocumentInput>) {
      if (ctx.signal.aborted) {
        return;
      }
      yield await ingestDocumentIsolated(deps, document, ctx);
    }
    return;
  }

  if (isGraphInlineDocumentInput(input)) {
    let entry: GraphIngestReportEntry;
    try {
      entry = await ingestInlineDocument(deps, input, ctx);
    } catch (error) {
      entry = {
        documentId: input.id,
        origin: input.origin ?? {
          uri: `${INLINE_DOCUMENT_URI_PREFIX}${input.id}`,
        },
        status: 'failed',
        reason: error instanceof Error ? error.message : String(error),
      };
    }
    yield entry;
    return;
  }

  if (isIngestDocumentInput(input)) {
    yield await ingestDocumentIsolated(deps, input, ctx);
    return;
  }

  throw new KnowledgeGraphConfigurationError(
    'Unsupported graph.ingest input; expected a document, list, async iterable or registered source.',
  );
}

export async function runGraphIngest(
  deps: GraphIngestServiceDeps,
  input: GraphIngestInput,
  options?: GraphIngestOptions,
): Promise<GraphIngestReport> {
  const entries: GraphIngestReportEntry[] = [];
  for await (const entry of iterateGraphIngest(
    deps,
    input,
    deps.createContext(options),
  )) {
    entries.push(entry);
  }
  return buildReport(entries);
}
