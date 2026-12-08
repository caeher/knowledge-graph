import { assertNotCancelled } from '../assert-not-cancelled.js';
import type {
  EmbeddingNormalization,
  EmbeddingVectorSpace,
} from '../embedding-vector-space.js';
import type { ProcessingContext } from '../provider-context.js';
import { sha256Hex } from '../llm/digest.js';
import type { EmbeddingProvider } from './embedding-provider.js';
import {
  withEmbedSignal,
  type EmbeddingEmbedInput,
  type EmbeddingEmbedOptions,
  type EmbeddingEmbedResult,
  type EmbeddingInputItem,
  type EmbeddingTextKind,
} from './embedding-types.js';

export interface CreateDeterministicEmbeddingProviderOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly space: EmbeddingVectorSpace;
  readonly defaultModel?: string | undefined;
  readonly maxBatchSize?: number | undefined;
  readonly onEmbedCall?:
    ((items: readonly EmbeddingInputItem[]) => void) | undefined;
}

function normalizeVector(
  values: readonly number[],
  normalization: EmbeddingNormalization,
): readonly number[] {
  if (normalization === 'none') {
    return values;
  }
  let sumSquares = 0;
  for (const value of values) {
    sumSquares += value * value;
  }
  if (sumSquares === 0) {
    return values;
  }
  const norm = Math.sqrt(sumSquares);
  const scaled = values.map((value) => value / norm);
  if (normalization === 'unit') {
    return scaled;
  }
  return scaled;
}

async function vectorForText(
  text: string,
  kind: EmbeddingTextKind,
  space: EmbeddingVectorSpace,
): Promise<readonly number[]> {
  const values: number[] = [];
  let round = 0;
  while (values.length < space.dimensions) {
    const digest = await sha256Hex(
      `${space.model}\0${space.normalization}\0${kind}\0${text}\0${String(round)}`,
    );
    for (let index = 0; index < digest.length - 1; index += 2) {
      const byte = Number.parseInt(digest.slice(index, index + 2), 16);
      values.push(byte / 127.5 - 1);
      if (values.length >= space.dimensions) {
        break;
      }
    }
    round += 1;
  }
  return normalizeVector(values, space.normalization);
}

/**
 * Provider determinista para pruebas: deriva vectores de un hash del texto sin red.
 */
export function createDeterministicEmbeddingProvider(
  options: CreateDeterministicEmbeddingProviderOptions,
): EmbeddingProvider {
  const space = options.space;
  const model = options.defaultModel ?? space.model;

  return {
    name: options.name ?? 'deterministic-embedding',
    version: options.version ?? '1.0.0',
    kind: 'embedding',
    execution: 'local',
    capabilities: ['batch'],
    embeddingVectorSpace: space,
    defaultModel: model,
    ...(options.maxBatchSize !== undefined
      ? { maxBatchSize: options.maxBatchSize }
      : {}),
    async embed(
      input: EmbeddingEmbedInput,
      ctx: ProcessingContext,
      embedOptions?: EmbeddingEmbedOptions | undefined,
    ): Promise<EmbeddingEmbedResult> {
      assertNotCancelled(withEmbedSignal(ctx, embedOptions));
      options.onEmbedCall?.(input.items);
      const vectors = await Promise.all(
        input.items.map((item) => vectorForText(item.text, item.kind, space)),
      );
      return {
        model: input.model ?? model,
        vectors,
      };
    },
  };
}
