import { KnowledgeGraphConfigurationError } from './errors.js';
import type { Provider } from './provider.js';

/** Normalización aplicada a vectores de embedding declarada por el provider. */
export type EmbeddingNormalization = 'none' | 'l2' | 'unit';

/**
 * Descriptor del espacio vectorial de un provider de embeddings.
 * Requerido para cadenas de fallback entre implementaciones intercambiables.
 */
export interface EmbeddingVectorSpace {
  readonly model: string;
  readonly dimensions: number;
  readonly normalization: EmbeddingNormalization;
}

export function embeddingVectorSpacesCompatible(
  left: EmbeddingVectorSpace,
  right: EmbeddingVectorSpace,
): boolean {
  return (
    left.model === right.model &&
    left.dimensions === right.dimensions &&
    left.normalization === right.normalization
  );
}

export function assertEmbeddingVectorSpacesCompatible(
  left: EmbeddingVectorSpace,
  right: EmbeddingVectorSpace,
): void {
  if (embeddingVectorSpacesCompatible(left, right)) {
    return;
  }

  throw new KnowledgeGraphConfigurationError(
    `Incompatible embedding vector spaces: "${left.model}" (${left.dimensions}d, ${left.normalization}) vs "${right.model}" (${right.dimensions}d, ${right.normalization}).`,
    {
      context: {
        leftModel: left.model,
        leftDimensions: left.dimensions,
        leftNormalization: left.normalization,
        rightModel: right.model,
        rightDimensions: right.dimensions,
        rightNormalization: right.normalization,
      },
    },
  );
}

export function requireEmbeddingVectorSpace(
  provider: Provider<'embedding'>,
): EmbeddingVectorSpace {
  const space = provider.embeddingVectorSpace;
  if (space === undefined) {
    throw new KnowledgeGraphConfigurationError(
      `Embedding provider "${provider.name}" must declare embeddingVectorSpace for fallback configuration.`,
      { context: { provider: provider.name } },
    );
  }
  return space;
}
