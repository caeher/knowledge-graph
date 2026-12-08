import {
  deriveEmbeddingCollectionName,
  resolveEmbeddingProviderLimits,
  supports,
  toVectorCollectionVectorSpace,
  type EmbeddingProvider,
  type ProcessingContext,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';

import { buildEntityResolutionRepresentation } from './build-entity-resolution-representation.js';
import {
  pairStableKey,
  type CandidatePair,
  type UniqueEntityResolutionMention,
} from './entity-resolution-blocking.js';

export type MentionVectors = ReadonlyMap<string, readonly number[]>;

/** Embeddings de cada mención por su identificador. */
export async function embedEntityResolutionMentions(
  mentions: readonly UniqueEntityResolutionMention[],
  embedding: EmbeddingProvider,
  ctx: ProcessingContext,
): Promise<MentionVectors> {
  const { maxBatchSize } = resolveEmbeddingProviderLimits(embedding, 64);
  const vectors = new Map<string, readonly number[]>();
  for (let start = 0; start < mentions.length; start += maxBatchSize) {
    const batch = mentions.slice(start, start + maxBatchSize);
    const result = await embedding.embed(
      {
        items: batch.map((mention) => ({
          text: buildEntityResolutionRepresentation(mention),
          kind: 'document' as const,
        })),
      },
      ctx,
    );
    for (const [index, mention] of batch.entries()) {
      const vector = result.vectors[index];
      if (vector === undefined) {
        throw new Error(
          `Embedding provider "${embedding.name}" returned ${String(result.vectors.length)} vectors for ${String(batch.length)} texts.`,
        );
      }
      vectors.set(mention.mentionId, vector);
    }
  }
  return vectors;
}

/**
 * Pares de menciones vecinas. Los vectores solo se guardan mientras dura la búsqueda, en
 * una colección propia, para no mezclarse con otros índices ni con ejecuciones anteriores.
 */
export async function findNeighborPairs(input: {
  readonly mentions: readonly UniqueEntityResolutionMention[];
  readonly vectors: MentionVectors;
  readonly embedding: EmbeddingProvider;
  readonly vectorStorage: VectorStorageProvider;
  readonly ctx: ProcessingContext;
  readonly collectionName?: string | undefined;
  readonly neighborLimit?: number | undefined;
}): Promise<CandidatePair<UniqueEntityResolutionMention>[]> {
  const { mentions, vectors, vectorStorage, ctx } = input;
  if (mentions.length < 2) {
    return [];
  }
  const space = input.embedding.embeddingVectorSpace;
  const collection =
    input.collectionName ??
    `entity_mentions__${deriveEmbeddingCollectionName(space)}`;
  const metrics = vectorStorage.vectorStorageLimits?.supportedMetrics;
  await vectorStorage.ensureCollection(
    {
      name: collection,
      vectorSpace: toVectorCollectionVectorSpace(
        space,
        metrics === undefined || metrics.includes('cosine')
          ? 'cosine'
          : metrics[0],
      ),
    },
    ctx,
  );

  const recordId = (mention: UniqueEntityResolutionMention) =>
    `${ctx.executionId}:${mention.mentionId}`;
  const byRecordId = new Map(
    mentions.map((mention) => [recordId(mention), mention]),
  );
  const canFilter = supports(vectorStorage, 'pre-filter');
  const limit = (input.neighborLimit ?? 8) + 1;
  const pairs = new Map<string, CandidatePair<UniqueEntityResolutionMention>>();
  try {
    await vectorStorage.upsert(
      collection,
      mentions.map((mention) => ({
        id: recordId(mention),
        vector: vectors.get(mention.mentionId)!,
        metadata: { entityType: mention.type },
      })),
      ctx,
    );
    for (const mention of mentions) {
      const matches = await vectorStorage.query(
        collection,
        {
          vector: vectors.get(mention.mentionId)!,
          // Sin filtro previo, los demás tipos ocupan parte de los resultados.
          limit: canFilter ? limit : limit * 4,
          ...(canFilter
            ? {
                filter: {
                  op: 'eq' as const,
                  field: { path: 'entityType' },
                  value: mention.type,
                },
              }
            : {}),
        },
        ctx,
      );
      for (const match of matches) {
        const neighbor = byRecordId.get(match.id);
        if (
          neighbor !== undefined &&
          neighbor !== mention &&
          neighbor.type === mention.type
        ) {
          const pair =
            mention.stableKey < neighbor.stableKey
              ? { left: mention, right: neighbor }
              : { left: neighbor, right: mention };
          pairs.set(pairStableKey(pair), pair);
        }
      }
    }
  } finally {
    await vectorStorage
      .delete(collection, [...byRecordId.keys()], {
        ...ctx,
        // También hay que limpiar si la operación se canceló.
        signal: new AbortController().signal,
      })
      .catch((error: unknown) => {
        ctx.logger.warn('Could not remove temporary mention vectors.', {
          collection,
          error: error instanceof Error ? error.message : String(error),
        });
      });
  }
  return [...pairs.values()];
}
