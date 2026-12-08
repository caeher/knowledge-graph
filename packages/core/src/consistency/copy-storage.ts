import {
  KnowledgeGraphConfigurationError,
  KnowledgeGraphNotFoundError,
  KnowledgeGraphUnsupportedCapabilityError,
  type GraphStorageProvider,
  type ProcessingContext,
  type VectorCollectionSpec,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';

import { createExecutionId } from '../execution-id.js';
import { createNoopLogger } from '../noop-logger.js';
import { toProviderLogger } from '../provider-logger.js';

const DEFAULT_BATCH_SIZE = 256;

const GRAPH_PHASES = ['nodes', 'edges', 'communities', 'documents'] as const;

export type CopyGraphPhase = (typeof GRAPH_PHASES)[number];

/** Serializable en JSON; su cursor solo sirve para el mismo almacenamiento de origen. */
export interface CopyGraphCheckpoint {
  readonly phase: CopyGraphPhase;
  readonly cursor?: string | undefined;
  readonly copied: Readonly<Record<CopyGraphPhase, number>>;
}

export type CopyGraphReport = CopyGraphCheckpoint['copied'];

interface CopyOptions<TProvider, TCheckpoint> {
  readonly source: TProvider;
  readonly target: TProvider;
  /** Espacio de trabajo que se copia; conserva su nombre en el destino. */
  readonly workspace: string;
  readonly batchSize?: number | undefined;
  readonly signal?: AbortSignal | undefined;
  /** Punto de control devuelto por una copia interrumpida. */
  readonly resumeFrom?: TCheckpoint | undefined;
  /** Se espera tras confirmar cada lote: es el lugar donde guardar el punto de control. */
  readonly onCheckpoint?:
    ((checkpoint: TCheckpoint) => void | Promise<void>) | undefined;
}

export type CopyGraphOptions = CopyOptions<
  GraphStorageProvider,
  CopyGraphCheckpoint
>;

export interface CopyVectorsCheckpoint {
  readonly collection: string;
  readonly cursor?: string | undefined;
  readonly done: boolean;
  /** Vectores copiados por colección; una colección terminada no se repite. */
  readonly copied: Readonly<Record<string, number>>;
}

export interface CopyVectorsOptions extends CopyOptions<
  VectorStorageProvider,
  CopyVectorsCheckpoint
> {
  /** Por defecto, todas las del espacio de trabajo. */
  readonly collections?: readonly string[] | undefined;
}

export type CopyVectorsReport = CopyVectorsCheckpoint['copied'];

interface Page<T> {
  readonly items: readonly T[];
  readonly nextCursor?: string | undefined;
}

function copyContext(options: {
  readonly workspace: string;
  readonly signal?: AbortSignal | undefined;
}): ProcessingContext {
  return {
    signal: options.signal ?? new AbortController().signal,
    workspace: { root: options.workspace },
    executionId: createExecutionId('copy'),
    logger: toProviderLogger(createNoopLogger()),
  };
}

function resolveBatchSize(value: number | undefined): number {
  const size = value ?? DEFAULT_BATCH_SIZE;
  if (!Number.isInteger(size) || size < 1) {
    throw new KnowledgeGraphConfigurationError(
      'batchSize must be a positive integer.',
      { context: { batchSize: size } },
    );
  }
  return size;
}

/** Copia una página y la siguiente hasta agotar el origen. */
async function copyPages<T>(
  ctx: ProcessingContext,
  startCursor: string | undefined,
  load: (cursor: string | undefined) => Promise<Page<T>>,
  write: (items: readonly T[]) => Promise<void>,
  onPage: (count: number, next: string | undefined) => Promise<void>,
): Promise<void> {
  let cursor = startCursor;
  do {
    ctx.signal.throwIfAborted();
    const page = await load(cursor);
    if (page.items.length > 0) {
      await write(page.items);
    }
    cursor = page.nextCursor;
    await onPage(page.items.length, cursor);
  } while (cursor !== undefined);
}

/**
 * Copia un grafo completo entre dos almacenamientos: nodos, relaciones, comunidades,
 * documentos y, al final, los metadatos con el estado del índice vectorial. Combina con lo
 * que ya hubiera en el destino y puede repetirse sin duplicar nada. Los dos providers
 * deben estar inicializados y el origen no debe cambiar mientras dura la copia.
 */
export async function copyGraph(
  options: CopyGraphOptions,
): Promise<CopyGraphReport> {
  const { source, target, resumeFrom } = options;
  const ctx = copyContext(options);
  const limit = resolveBatchSize(options.batchSize);
  const copied: Record<CopyGraphPhase, number> = {
    ...(resumeFrom?.copied ?? {
      nodes: 0,
      edges: 0,
      communities: 0,
      documents: 0,
    }),
  };
  const first =
    resumeFrom === undefined ? 0 : GRAPH_PHASES.indexOf(resumeFrom.phase);
  if (first === -1) {
    throw new KnowledgeGraphConfigurationError(
      `Unknown copyGraph checkpoint phase "${String(resumeFrom?.phase)}".`,
    );
  }

  for (const [index, phase] of GRAPH_PHASES.entries()) {
    if (index < first) {
      continue;
    }
    const start = index === first ? resumeFrom?.cursor : undefined;
    const onPage = async (
      count: number,
      cursor: string | undefined,
    ): Promise<void> => {
      copied[phase] += count;
      // Sin cursor la fase ha terminado: se reanuda al principio de la siguiente.
      const next = cursor === undefined ? GRAPH_PHASES[index + 1] : phase;
      if (next !== undefined) {
        await options.onCheckpoint?.({
          phase: next,
          ...(cursor === undefined ? {} : { cursor }),
          copied: { ...copied },
        });
      }
    };
    switch (phase) {
      case 'nodes':
        await copyPages(
          ctx,
          start,
          (cursor) => source.listNodes({ limit, cursor }, ctx),
          (items) => target.upsertNodes(items, ctx),
          onPage,
        );
        break;
      case 'edges':
        await copyPages(
          ctx,
          start,
          (cursor) => source.listEdges({ limit, cursor }, ctx),
          (items) => target.upsertEdges(items, ctx),
          onPage,
        );
        break;
      case 'communities':
        await copyPages(
          ctx,
          start,
          async (cursor) => {
            try {
              return await source.listCommunities({ limit, cursor }, ctx);
            } catch (error) {
              // Un origen sin comunidades no tiene nada que copiar.
              if (error instanceof KnowledgeGraphUnsupportedCapabilityError) {
                return { items: [] };
              }
              throw error;
            }
          },
          (items) => target.upsertCommunities(items, ctx),
          onPage,
        );
        break;
      case 'documents':
        await copyPages(
          ctx,
          start,
          (cursor) => source.listDocumentMetadata({ limit, cursor }, ctx),
          (items) => target.upsertDocumentMetadata(items, ctx),
          onPage,
        );
        break;
      default: {
        const _exhaustive: never = phase;
        return _exhaustive;
      }
    }
  }
  const metadata = await source.getGraphMetadata(ctx);
  if (metadata !== null) {
    await target.upsertGraphMetadata(metadata, ctx);
  }
  return copied;
}

async function resolveCollections(
  options: CopyVectorsOptions,
  ctx: ProcessingContext,
): Promise<readonly VectorCollectionSpec[]> {
  if (options.source.listCollections === undefined) {
    throw new KnowledgeGraphConfigurationError(
      `Vector storage "${options.source.name}" cannot list its collections, so their vector spaces are unknown.`,
      { context: { provider: options.source.name } },
    );
  }
  const specs = await options.source.listCollections(ctx);
  if (options.collections === undefined) {
    return [...specs].sort((a, b) => (a.name < b.name ? -1 : 1));
  }
  return options.collections.map((name) => {
    const spec = specs.find((candidate) => candidate.name === name);
    if (spec === undefined) {
      throw new KnowledgeGraphNotFoundError(
        `Vector collection "${name}" does not exist in the source storage.`,
        { context: { collection: name } },
      );
    }
    return spec;
  });
}

/**
 * Copia los vectores ya calculados, con su espacio vectorial y sus metadatos, sin llamar
 * al modelo de embeddings. Los dos providers deben estar inicializados y el origen no debe
 * cambiar mientras dura la copia.
 */
export async function copyVectors(
  options: CopyVectorsOptions,
): Promise<CopyVectorsReport> {
  const { source, target, resumeFrom } = options;
  const ctx = copyContext(options);
  const limit = resolveBatchSize(options.batchSize);
  const copied: Record<string, number> = { ...resumeFrom?.copied };
  for (const spec of await resolveCollections(options, ctx)) {
    const collection = spec.name;
    const current =
      resumeFrom?.collection === collection ? resumeFrom : undefined;
    if (current?.done ?? Object.hasOwn(copied, collection)) {
      continue;
    }
    await target.ensureCollection(spec, ctx);
    await copyPages(
      ctx,
      current?.cursor,
      (cursor) => source.list(collection, { limit, cursor }, ctx),
      (items) => target.upsert(collection, items, ctx),
      async (count, cursor) => {
        copied[collection] = (copied[collection] ?? 0) + count;
        await options.onCheckpoint?.({
          collection,
          ...(cursor === undefined ? {} : { cursor }),
          done: cursor === undefined,
          copied: { ...copied },
        });
      },
    );
  }
  return copied;
}
