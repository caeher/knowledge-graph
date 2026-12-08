import type { EmbeddingVectorSpace } from '@caeher/knowledge-graph-contracts';

import type {
  EmbeddingTextLengthPolicy,
  PrepareEmbeddingTextOptions,
} from './embedding-text.js';

export interface TransformersEmbedRuntimeInput {
  readonly model: string;
  readonly texts: readonly string[];
  readonly signal?: AbortSignal | undefined;
}

export interface TransformersEmbeddingRuntime {
  embed(
    input: TransformersEmbedRuntimeInput,
  ): Promise<readonly (readonly number[])[]>;
  dispose?(): Promise<void>;
}

export interface TransformersEmbeddingOptions extends PrepareEmbeddingTextOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly embeddingVectorSpace: EmbeddingVectorSpace;
  readonly defaultModel?: string | undefined;
  readonly maxBatchSize?: number | undefined;
  /**
   * Runtime inyectado (recomendado en pruebas). Si se omite, `initialize` puede cargar el
   * modelo cuando {@link TransformersEmbeddingOptions.allowModelDownload} es `true`.
   */
  readonly runtime?: TransformersEmbeddingRuntime | undefined;
  /**
   * Cuando es `false` (por defecto), no se descargan pesos; debe inyectar `runtime` o
   * pasar a `true` explícitamente en aplicaciones que acepten la descarga.
   */
  readonly allowModelDownload?: boolean | undefined;
}

export interface CreateTransformersJsEmbeddingRuntimeOptions {
  readonly model: string;
  readonly allowModelDownload: boolean;
  /** Normaliza cada vector a longitud 1 (por defecto, `true`). */
  readonly normalize?: boolean | undefined;
  /** Qué hacer si un texto supera los tokens del modelo (por defecto, fallar). */
  readonly lengthPolicy?: EmbeddingTextLengthPolicy | undefined;
}
