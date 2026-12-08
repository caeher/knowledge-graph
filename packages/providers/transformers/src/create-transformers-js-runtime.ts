import {
  KnowledgeGraphCancelledError,
  KnowledgeGraphConfigurationError,
  KnowledgeGraphValidationError,
} from '@caeher/knowledge-graph-contracts';

import type {
  CreateTransformersJsEmbeddingRuntimeOptions,
  TransformersEmbeddingRuntime,
} from './transformers-embedding-types.js';

interface FeatureExtractionPipeline {
  (
    text: string,
    options?: { pooling?: string; normalize?: boolean },
  ): Promise<{ data: Float32Array | number[] }>;
  readonly tokenizer?: {
    readonly model_max_length?: number;
    encode(text: string): readonly number[];
  };
  dispose?(): Promise<unknown>;
}

/**
 * Crea un runtime sobre Transformers.js. Requiere `allowModelDownload: true` y descarga
 * el modelo de Hugging Face la primera vez.
 */
export async function createTransformersJsEmbeddingRuntime(
  options: CreateTransformersJsEmbeddingRuntimeOptions,
): Promise<TransformersEmbeddingRuntime> {
  if (!options.allowModelDownload) {
    throw new KnowledgeGraphConfigurationError(
      'Transformers.js model download is disabled. Pass allowModelDownload: true or inject a TransformersEmbeddingRuntime.',
      { context: { model: options.model } },
    );
  }

  const { pipeline } = (await import('@huggingface/transformers')) as {
    pipeline: (
      task: 'feature-extraction',
      model: string,
    ) => Promise<FeatureExtractionPipeline>;
  };
  const extractor = await pipeline('feature-extraction', options.model);

  /** El pipeline recorta en silencio lo que supera el límite del modelo. */
  const assertFits = (text: string) => {
    const limit = extractor.tokenizer?.model_max_length;
    if (options.lengthPolicy === 'truncate' || limit === undefined) {
      return;
    }
    const tokens = extractor.tokenizer!.encode(text).length;
    if (tokens > limit) {
      throw new KnowledgeGraphValidationError([
        {
          path: 'embedding.text',
          reason: `Text has ${String(tokens)} tokens and the model accepts ${String(limit)}.`,
        },
      ]);
    }
  };

  return {
    async embed(input) {
      const vectors: (readonly number[])[] = [];
      for (const text of input.texts) {
        if (input.signal?.aborted === true) {
          throw new KnowledgeGraphCancelledError('Embedding was cancelled.');
        }
        assertFits(text);
        const output = await extractor(text, {
          pooling: 'mean',
          normalize: options.normalize ?? true,
        });
        vectors.push(Array.from(output.data));
      }
      return vectors;
    },
    async dispose() {
      // No todas las versiones exponen dispose.
      await extractor.dispose?.();
    },
  };
}
