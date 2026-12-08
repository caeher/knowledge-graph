import {
  KnowledgeGraphConfigurationError,
  type CacheProvider,
  type GraphDocumentMetadata,
  type GraphIngestInput,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import { sha256Hex, type JsonValue } from '@caeher/knowledge-graph-graph-model';
import {
  batchStream,
  mapStream,
  runPipeline,
  type PipelineItemError,
  type PipelineRunStatus,
} from '@caeher/knowledge-graph-pipeline';

import { trySettlePendingVectors } from '../consistency/repair-vectors.js';
import { createExecutionId } from '../execution-id.js';
import { iterateGraphIngest } from '../ingest/run-graph-ingest.js';
import type { GraphPipelinePreset } from './graph-builder-types.js';
import {
  LAST_BUILT_CHECKSUM_METADATA_KEY,
  STREAM_BUILD_METADATA_KEY,
} from './ingest-document-keys.js';
import { listProvidersOfKind } from './listed-providers.js';
import {
  listRemovedDocumentIds,
  toLoadedIngestDocument,
  toPipelineDocuments,
  type LoadedIngestDocument,
} from './load-ingested-documents.js';
import {
  resolveOrphanNodePolicy,
  type OrphanNodePolicy,
} from './orphan-node-policy.js';
import { retireDocumentEvidence } from './retire-document-evidence.js';
import {
  createRetireDeps,
  pipelineIdFor,
  planGraphBuild,
  resolvePreset,
  type GraphBuildServiceDeps,
} from './run-graph-build.js';
import type {
  GraphBuildCommit,
  GraphBuildPersistResultRef,
} from './stages/persist-stage.js';
import { listingFingerprintMatches } from './sync-fingerprint.js';

const DEFAULT_BATCH_SIZE = 16;
const DEFAULT_CONCURRENCY = 2;
const MAX_REPORTED_ERRORS = 100;

export interface GraphBuildStreamOptions {
  /**
   * Documentos que se incorporan sobre la marcha, como en `graph.ingest()`. Si se omite,
   * construye los que ya están incorporados.
   */
  readonly input?: GraphIngestInput | undefined;
  /** Documentos por lote. Por defecto, 16. */
  readonly batchSize?: number | undefined;
  /** Lotes en curso a la vez; con `batchSize` acota la memoria. Por defecto, 2. */
  readonly concurrency?: number | undefined;
  /**
   * Las relaciones entre documentos, la poda y los umbrales de peso solo ven un lote.
   * Con `'batch'` se acepta ese resultado parcial; si no, usarlos es un error.
   */
  readonly crossDocument?: 'reject' | 'batch' | undefined;
  /** Cambiarlo vuelve a procesar los documentos que ya se construyeron. */
  readonly revision?: string | undefined;
  readonly preset?: GraphPipelinePreset | undefined;
  readonly orphanNodes?: OrphanNodePolicy | undefined;
  readonly signal?: AbortSignal | undefined;
  readonly executionId?: string | undefined;
  readonly onBatch?: ((batch: GraphBuildStreamBatch) => void) | undefined;
}

/** Lote terminado: sus documentos no se repiten si la ejecución se interrumpe. */
export interface GraphBuildStreamBatch {
  readonly documentIds: readonly string[];
  readonly errors: readonly PipelineItemError[];
  readonly nodesUpserted: number;
  readonly edgesUpserted: number;
}

export interface GraphBuildStreamReport {
  readonly status: PipelineRunStatus;
  readonly executionId: string;
  readonly durationMs: number;
  readonly batches: number;
  /** Documentos construidos en esta ejecución. */
  readonly built: number;
  /** Ya construidos con el mismo contenido y configuración. */
  readonly unchanged: number;
  /** No admitidos en la ingesta, por ejemplo por su tamaño. */
  readonly skipped: number;
  readonly failed: number;
  readonly nodesUpserted: number;
  readonly edgesUpserted: number;
  /** Primeros 100 errores; `onBatch` recibe todos los de cada lote. */
  readonly errors: readonly PipelineItemError[];
}

interface Counters {
  unchanged: number;
  skipped: number;
  failed: number;
  readonly errors: PipelineItemError[];
}

function pushError(counters: Counters, error: PipelineItemError): void {
  if (counters.errors.length < MAX_REPORTED_ERRORS) {
    counters.errors.push(error);
  }
}

interface BatchResult extends GraphBuildStreamBatch {
  readonly status: PipelineRunStatus;
  readonly failed: number;
}

function rejectCrossDocumentWork(
  deps: GraphBuildServiceDeps,
  stages: readonly string[],
): void {
  const engine = deps.pipeline?.relationships;
  const reasons = [
    ...stages.map((id) => `stage "${id}"`),
    ...(engine?.pruning === undefined ? [] : ['relationship pruning']),
    ...([engine?.defaultThresholds, ...(engine?.thresholdRules ?? [])].some(
      (rule) => rule?.minWeight !== undefined,
    )
      ? ['minWeight thresholds']
      : []),
  ];
  if (reasons.length > 0) {
    throw new KnowledgeGraphConfigurationError(
      `graph.buildStream() only sees one batch of documents at a time, but these need all of them: ${reasons.join(', ')}. Use graph.build(), or crossDocument: 'batch' to accept partial results.`,
      { context: { reasons } },
    );
  }
}

/** Identifica la configuración: si cambia, lo construido antes ya no vale. */
async function configurationKey(
  deps: GraphBuildServiceDeps,
  stages: ReturnType<typeof planGraphBuild>['stages'],
  options: GraphBuildStreamOptions,
): Promise<string> {
  const kinds = [
    'parser',
    'chunking',
    'keyword',
    'entity',
    'relationship',
    'embedding',
  ] as const;
  return sha256Hex(
    JSON.stringify([
      stages.map(({ id, version, cacheConfig }) => [id, version, cacheConfig]),
      kinds.map((kind) =>
        listProvidersOfKind(deps.registry, kind).map(({ name, version }) => [
          name,
          version,
        ]),
      ),
      deps.pipeline?.relationships,
      deps.pipeline?.minKeywordScore,
      deps.pipeline?.minEntityConfidence,
      options.revision,
    ]),
  );
}

function isBuilt(record: GraphDocumentMetadata, key: string): boolean {
  const { checksum } = record;
  return (
    checksum !== undefined &&
    record.metadata[STREAM_BUILD_METADATA_KEY] === `${key}:${checksum}`
  );
}

/** Documentos por construir, leídos solo cuando hay hueco para ellos. */
async function* pendingDocuments(
  deps: GraphBuildServiceDeps,
  ctx: ProcessingContext,
  key: string,
  pageSize: number,
  input: GraphIngestInput | undefined,
  counters: Counters,
): AsyncGenerator<LoadedIngestDocument> {
  const select = (
    record: GraphDocumentMetadata,
  ): LoadedIngestDocument | undefined => {
    if (isBuilt(record, key)) {
      counters.unchanged += 1;
      return undefined;
    }
    return toLoadedIngestDocument(record);
  };

  if (input === undefined) {
    let cursor: string | undefined;
    do {
      const page = await deps.storage.listDocumentMetadata(
        { limit: pageSize, cursor },
        ctx,
      );
      for (const record of page.items) {
        const document = select(record);
        if (document !== undefined) {
          yield document;
        }
      }
      cursor = page.nextCursor;
    } while (cursor !== undefined && !ctx.signal.aborted);
    return;
  }

  for await (const entry of iterateGraphIngest(deps, input, ctx, {
    skipListed: async (listed, documentId) => {
      const [record] = await deps.storage.getDocumentMetadata(
        [documentId],
        ctx,
      );
      return record !== undefined &&
        isBuilt(record, key) &&
        listingFingerprintMatches(listed, record)
        ? { documentId, origin: { uri: listed.uri }, status: 'unchanged' }
        : undefined;
    },
  })) {
    if (entry.status === 'skipped') {
      counters.skipped += 1;
      continue;
    }
    if (entry.status === 'failed') {
      counters.failed += 1;
      counters.errors.push({
        stageId: 'ingest',
        documentId: entry.documentId,
        policy: 'skip-document',
        message: entry.reason ?? 'Document ingestion failed.',
      });
      continue;
    }
    const [record] = await deps.storage.getDocumentMetadata(
      [entry.documentId],
      ctx,
    );
    const document = record === undefined ? undefined : select(record);
    if (document !== undefined) {
      yield document;
    }
  }
}

async function annotateDocuments(
  deps: GraphBuildServiceDeps,
  ctx: ProcessingContext,
  documentIds: readonly string[],
  annotate: (
    record: GraphDocumentMetadata,
  ) => Readonly<Record<string, JsonValue>> | undefined,
): Promise<void> {
  if (documentIds.length === 0) {
    return;
  }
  const records = await deps.storage.getDocumentMetadata(documentIds, ctx);
  const updated = records.flatMap((record) => {
    const metadata = record === undefined ? undefined : annotate(record);
    return record === undefined || metadata === undefined
      ? []
      : [{ ...record, metadata: { ...record.metadata, ...metadata } }];
  });
  if (updated.length > 0) {
    await deps.storage.upsertDocumentMetadata(updated, ctx);
  }
}

/**
 * Los documentos que nunca se escribieron no tienen evidencia que retirar: basta leer los
 * elementos que aportan. Para los demás hay que recorrer el grafo, de página en página.
 */
async function wroteBefore(
  deps: GraphBuildServiceDeps,
  ctx: ProcessingContext,
  documentIds: readonly string[],
): Promise<boolean> {
  const records = await deps.storage.getDocumentMetadata(documentIds, ctx);
  return records.some(
    (record) =>
      record?.metadata[LAST_BUILT_CHECKSUM_METADATA_KEY] !== undefined,
  );
}

/**
 * Los lotes se extraen a la vez pero se escriben de uno en uno y en orden: cada escritura
 * lee el grafo que dejó la anterior.
 */
function createWriteQueue() {
  let last: Promise<void> = Promise.resolve();
  return (): { readonly turn: Promise<void>; readonly release: () => void } => {
    const turn = last;
    let release = (): void => undefined;
    last = new Promise<void>((resolve) => {
      release = resolve;
    });
    return { turn, release };
  };
}

export async function runGraphBuildStream(
  deps: GraphBuildServiceDeps,
  options: GraphBuildStreamOptions = {},
): Promise<GraphBuildStreamReport> {
  const startedAt = Date.now();
  const batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE;
  const concurrency = options.concurrency ?? DEFAULT_CONCURRENCY;
  const preset = resolvePreset(deps.pipeline, options);
  const orphanNodes = resolveOrphanNodePolicy(
    options.orphanNodes ?? deps.pipeline?.orphanNodes,
  );
  const executionId = options.executionId ?? createExecutionId('build-stream');
  const ctx = deps.createContext({ executionId, signal: options.signal });

  const reference = planGraphBuild(deps, {
    preset,
    orphanNodes,
    documents: [],
    removedDocumentIds: [],
  });
  if (options.crossDocument !== 'batch') {
    rejectCrossDocumentWork(deps, reference.crossDocumentStages);
  }
  const key = await configurationKey(deps, reference.stages, options);

  const removedIds = await listRemovedDocumentIds(deps.storage, ctx);
  await retireDocumentEvidence(createRetireDeps(deps, ctx), removedIds, {
    orphanNodes,
    engine: deps.pipeline?.relationships,
  });

  const counters: Counters = {
    unchanged: 0,
    skipped: 0,
    failed: 0,
    errors: [],
  };
  const enqueueWrite = createWriteQueue();

  const buildBatch = async (
    batch: readonly LoadedIngestDocument[],
    signal: AbortSignal,
  ): Promise<BatchResult> => {
    const { turn, release } = enqueueWrite();
    try {
      // Si una fuente repite un documento, vale la última versión.
      const documents = [
        ...new Map(batch.map((item) => [item.documentId, item])).values(),
      ];
      const batchCtx = { ...ctx, signal };
      const result: GraphBuildPersistResultRef = { current: undefined };
      let written: readonly string[] = [];
      const commit: GraphBuildCommit = async (documentIds, write) => {
        await turn;
        signal.throwIfAborted();
        const lookup = (await wroteBefore(deps, batchCtx, documentIds))
          ? 'scan'
          : 'desired';
        const report = await write(lookup);
        written = documentIds;
        return report;
      };
      const plan = planGraphBuild(deps, {
        preset,
        orphanNodes,
        documents,
        removedDocumentIds: [],
        persistResultRef: result,
        commit,
      });
      const report = await runPipeline({
        pipelineId: deps.pipeline?.id ?? pipelineIdFor(preset),
        stages: plan.stages,
        documents: toPipelineDocuments(documents),
        providers: deps.registry,
        events: deps.events,
        workspace: deps.workspace,
        logger: ctx.logger,
        signal,
        executionId,
        ...(plan.cache === undefined
          ? {}
          : { cache: plan.cache as CacheProvider }),
      });
      const withErrors = new Set(report.errors.map((item) => item.documentId));
      const finished =
        report.status === 'completed'
          ? written.filter((id) => !withErrors.has(id))
          : [];
      const checksums = new Map(
        documents.map(({ documentId, checksum }) => [documentId, checksum]),
      );
      await annotateDocuments(deps, batchCtx, finished, (record) => {
        const checksum = checksums.get(record.documentId);
        return checksum === undefined
          ? undefined
          : {
              [LAST_BUILT_CHECKSUM_METADATA_KEY]: checksum,
              [STREAM_BUILD_METADATA_KEY]: `${key}:${checksum}`,
            };
      });
      return {
        status: report.status,
        documentIds: finished,
        failed: documents.length - finished.length,
        errors: report.errors,
        nodesUpserted: result.current?.nodesUpserted ?? 0,
        edgesUpserted: result.current?.edgesUpserted ?? 0,
      };
    } finally {
      release();
    }
  };

  let status: PipelineRunStatus = 'completed';
  let batches = 0;
  let built = 0;
  let nodesUpserted = 0;
  let edgesUpserted = 0;
  const settle = () =>
    trySettlePendingVectors(
      {
        storage: deps.storage,
        index: deps.vectorIndexDeps,
        vectorCollections: deps.pipeline?.vectorCollections ?? [],
      },
      ctx,
    );
  try {
    const documents = pendingDocuments(
      deps,
      ctx,
      key,
      batchSize,
      options.input,
      counters,
    );
    for await (const result of mapStream(
      batchStream(documents, batchSize),
      buildBatch,
      { concurrency, signal: ctx.signal },
    )) {
      batches += 1;
      built += result.documentIds.length;
      counters.failed += result.failed;
      nodesUpserted += result.nodesUpserted;
      edgesUpserted += result.edgesUpserted;
      for (const error of result.errors) {
        pushError(counters, error);
      }
      const { documentIds, errors } = result;
      options.onBatch?.({
        documentIds,
        errors,
        nodesUpserted: result.nodesUpserted,
        edgesUpserted: result.edgesUpserted,
      });
      if (result.status !== 'completed') {
        status = result.status;
        break;
      }
      await settle();
    }
  } catch (error) {
    if (!ctx.signal.aborted) {
      throw error;
    }
  }
  if (ctx.signal.aborted) {
    status = 'cancelled';
  }
  return {
    status,
    executionId,
    durationMs: Date.now() - startedAt,
    batches,
    built,
    unchanged: counters.unchanged,
    skipped: counters.skipped,
    failed: counters.failed,
    nodesUpserted,
    edgesUpserted,
    errors: counters.errors,
  };
}
