import type {
  CacheProvider,
  JsonValue,
  ProcessingContext,
  ProviderKind,
  ProviderResolver,
} from '@caeher/knowledge-graph-contracts';
import type { EventBus } from '@caeher/knowledge-graph-event-system';

/** Ámbito de ejecución de una etapa respecto a los elementos de entrada. */
export type StageScope = 'document' | 'chunk' | 'global';

/** Política ante un fallo durante el procesamiento de un elemento. */
export type StageErrorPolicy = 'stop' | 'skip-document' | 'degrade';

export interface StageProviderRequirement {
  readonly kind: ProviderKind;
  readonly name?: string | undefined;
}

/** Entrada mínima de un documento en una ejecución del pipeline. */
export interface PipelineDocument {
  readonly id: string;
  /** Entrada propia del documento, disponible en sus etapas junto a las dependencias. */
  readonly data?: StageInputBag | undefined;
  /**
   * Hash del contenido. Forma parte de la clave de caché; si se omite, se calcula a
   * partir de `data`. Es necesario cuando una etapa lee el contenido por otra vía.
   */
  readonly contentHash?: string | undefined;
  readonly chunks?: readonly PipelineChunk[] | undefined;
}

export interface PipelineChunk {
  readonly id: string;
  /** Hash del texto del chunk; si cambia, solo se invalidan etapas de ese chunk. */
  readonly contentHash?: string | undefined;
}

/** Contexto del elemento actual cuando el ámbito no es global. */
export type StageItemContext =
  | { readonly kind: 'document'; readonly documentId: string }
  | {
      readonly kind: 'chunk';
      readonly documentId: string;
      readonly chunkId: string;
    };

/**
 * Salidas de las dependencias por id de etapa. Si la dependencia tiene un ámbito más
 * fino, llegan agrupadas: `{ [documentId]: salida }` o `{ [chunkId]: salida }`.
 */
export type StageInputBag = Readonly<Record<string, unknown>>;

export interface StageRunContext extends ProcessingContext {
  readonly pipelineId: string;
  readonly stageId: string;
  readonly providers: ProviderResolver;
  readonly events: EventBus;
}

export interface StageDefinition<
  TInput extends StageInputBag = StageInputBag,
  TOutput = unknown,
> {
  readonly id: string;
  readonly version: string;
  readonly scope: StageScope;
  readonly dependsOn?: readonly string[] | undefined;
  readonly requiresProviders?: readonly StageProviderRequirement[] | undefined;
  readonly onError?: StageErrorPolicy | undefined;
  /** Si es `false`, la etapa no lee ni persiste resultados en la caché de etapa. */
  readonly storable?: boolean | undefined;
  /** Configuración que participa en la clave de caché de la etapa. */
  readonly cacheConfig?: JsonValue | undefined;
  readonly run: (
    ctx: StageRunContext,
    input: TInput,
    item: StageItemContext | undefined,
  ) => Promise<TOutput>;
}

/** Definición de etapa con los genéricos de entrada/salida borrados. */
export type AnyStageDefinition = StageDefinition<StageInputBag, unknown>;

export interface StageExecutionStats {
  readonly stageId: string;
  readonly durationMs: number;
  /** Elementos ejecutados en esta corrida (no reutilizados). */
  readonly computed: number;
  /** Elementos servidos desde caché de etapa. */
  readonly reused: number;
  readonly processed: number;
  readonly skipped: number;
  readonly failed: number;
  readonly degraded: number;
}

/** Fuerza recomputo total o desde una etapa y sus dependientes. */
export type PipelineForceExecution = boolean | { readonly fromStageId: string };

export type PipelineRunStatus = 'completed' | 'failed' | 'cancelled';

/** Fallo de un elemento, también cuando la política permitió continuar. */
export interface PipelineItemError {
  readonly stageId: string;
  readonly documentId?: string | undefined;
  readonly chunkId?: string | undefined;
  readonly policy: StageErrorPolicy;
  readonly code?: string | undefined;
  readonly message: string;
}

export interface PipelineExecutionReport {
  readonly pipelineId: string;
  readonly executionId: string;
  readonly status: PipelineRunStatus;
  readonly durationMs: number;
  readonly documents: {
    readonly total: number;
    readonly processed: number;
    readonly failed: number;
    readonly skipped: number;
  };
  readonly stages: readonly StageExecutionStats[];
  readonly errors: readonly PipelineItemError[];
}

/** Avance de un elemento de etapa durante {@link runPipeline}. */
export interface PipelineProgressUpdate {
  readonly pipelineId: string;
  readonly executionId: string;
  readonly stageId: string;
  readonly computed: number;
  readonly reused: number;
  readonly skipped: number;
  readonly failed: number;
  readonly degraded: number;
}

export interface RunPipelineOptions {
  readonly pipelineId: string;
  readonly stages: readonly AnyStageDefinition[];
  readonly documents: readonly PipelineDocument[];
  readonly providers: ProviderResolver;
  readonly events: EventBus;
  readonly workspace: ProcessingContext['workspace'];
  readonly logger?: ProcessingContext['logger'] | undefined;
  readonly signal?: AbortSignal | undefined;
  /** Máximo de elementos en ejecución a la vez, sumando todas las etapas. */
  readonly concurrency?: number | undefined;
  readonly executionId?: string | undefined;
  readonly cache?: CacheProvider | undefined;
  readonly cacheNamespace?: string | undefined;
  readonly forceExecution?: PipelineForceExecution | undefined;
  /** Invalida la caché de etapa etiquetada por documento antes de ejecutar. */
  readonly invalidateDocuments?: readonly string[] | undefined;
  readonly onProgress?: ((update: PipelineProgressUpdate) => void) | undefined;
}
