import type { ProcessingContext } from '../provider-context.js';

/** Rol del texto respecto al modelo (índice documental vs consulta). */
export type EmbeddingTextKind = 'document' | 'query';

export interface EmbeddingInputItem {
  readonly text: string;
  readonly kind: EmbeddingTextKind;
}

export interface EmbeddingEmbedInput {
  readonly items: readonly EmbeddingInputItem[];
  readonly model?: string | undefined;
}

export interface EmbeddingEmbedResult {
  readonly model: string;
  readonly vectors: readonly (readonly number[])[];
}

export interface EmbeddingEmbedOptions {
  readonly signal?: AbortSignal | undefined;
}

/** Contexto cuya señal se cancela con la del proceso o con la de la llamada. */
export function withEmbedSignal(
  ctx: ProcessingContext,
  options: EmbeddingEmbedOptions | undefined,
): ProcessingContext {
  return options?.signal === undefined
    ? ctx
    : { ...ctx, signal: AbortSignal.any([ctx.signal, options.signal]) };
}

export interface EmbeddingProviderLimits {
  /** Tamaño máximo de lote por llamada a {@link EmbeddingProvider.embed}. */
  readonly maxBatchSize: number;
}

export function resolveEmbeddingProviderLimits(
  provider: { readonly maxBatchSize?: number | undefined },
  fallbackMaxBatchSize: number,
): EmbeddingProviderLimits {
  const maxBatchSize = provider.maxBatchSize ?? fallbackMaxBatchSize;
  if (!Number.isInteger(maxBatchSize) || maxBatchSize <= 0) {
    throw new RangeError('maxBatchSize must be a positive integer');
  }
  return { maxBatchSize };
}
