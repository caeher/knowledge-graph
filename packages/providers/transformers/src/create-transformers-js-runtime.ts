import { KnowledgeGraphConfigurationError } from '@knowledge-graph/contracts';

import type {
  CreateTransformersJsEmbeddingRuntimeOptions,
  TransformersEmbeddingRuntime,
} from './transformers-embedding-types.js';

type FeatureExtractionPipeline = (
  text: string,
  options?: { pooling?: string; normalize?: boolean },
) => Promise<{ data: Float32Array | number[] }>;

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

  return {
    async embed(input) {
      if (input.signal?.aborted === true) {
        throw new Error('Embedding request cancelled.');
      }
      const vectors: (readonly number[])[] = [];
      for (const text of input.texts) {
        const output = await extractor(text, {
          pooling: 'mean',
          normalize: true,
        });
        vectors.push(Array.from(output.data));
      }
      return vectors;
    },
    async dispose() {
      // Liberación best-effort: el pipeline no expone dispose en todas las versiones.
    },
  };
}
