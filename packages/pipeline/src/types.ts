import type {
  CacheProvider,
  JsonValue,
  ProcessingContext,
  ProviderKind,
  ProviderResolver,
} from '@knowledge-graph/contracts';
import type { EventBus } from '@knowledge-graph/event-system';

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
  readonly chunks?: readonly PipelineChunk[] | undefined;
}

export interface PipelineChunk {
  readonly id: string;
}

/** Contexto del elemento actual cuando el ámbito no es global. */
export type StageItemContext =
  | { readonly kind: 'document'; readonly documentId: string }
  | {
      readonly kind: 'chunk';
      readonly documentId: string;
      readonly chunkId: string;
    };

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
  /** Máximo de etapas o elementos documento/chunk ejecutándose a la vez. */
  readonly concurrency?: number | undefined;
  readonly executionId?: string | undefined;
  readonly cache?: CacheProvider | undefined;
  readonly cacheNamespace?: string | undefined;
  readonly forceExecution?: PipelineForceExecution | undefined;
  /** Invalida la caché de etapa etiquetada por documento antes de ejecutar. */
  readonly invalidateDocuments?: readonly string[] | undefined;
}
