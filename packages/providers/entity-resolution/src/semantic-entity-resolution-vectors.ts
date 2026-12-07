import {
  deriveEmbeddingCollectionName,
  resolveEmbeddingProviderLimits,
  toVectorCollectionVectorSpace,
  type EmbeddingProvider,
  type ProcessingContext,
  type VectorRecord,
  type VectorStorageProvider,
} from '@knowledge-graph/contracts';

import { buildEntityResolutionRepresentation } from './build-entity-resolution-representation.js';
import {
  dedupeMentions,
  mentionPairStableKey,
  type UniqueEntityResolutionMention,
  uniqueMentionFromInput,
} from './entity-resolution-mention-blocking.js';
import type { EntityResolutionMention } from './entity-resolution-types.js';

const DEFAULT_NEIGHBOR_LIMIT = 8;

export interface EmbedEntityResolutionMentionsResult {
  readonly collection: string;
  readonly vectorsByMentionId: ReadonlyMap<string, readonly number[]>;
}

export async function embedEntityResolutionMentions(input: {
  readonly mentions: readonly EntityResolutionMention[];
  readonly embedding: EmbeddingProvider;
  readonly vectorStorage: VectorStorageProvider;
  readonly ctx: ProcessingContext;
  readonly collectionName?: string | undefined;
}): Promise<EmbedEntityResolutionMentionsResult> {
  const unique = dedupeMentions(input.mentions);
  const collection =
    input.collectionName ??
    deriveEmbeddingCollectionName(input.embedding.embeddingVectorSpace);

  await input.vectorStorage.ensureCollection(
    {
      name: collection,
      vectorSpace: toVectorCollectionVectorSpace(
        input.embedding.embeddingVectorSpace,
        'cosine',
      ),
    },
    input.ctx,
  );

  const limits = resolveEmbeddingProviderLimits(input.embedding, 64);
  const vectorsByMentionId = new Map<string, readonly number[]>();
  const records: VectorRecord[] = [];

  for (let index = 0; index < unique.length; index += limits.maxBatchSize) {
    const batch = unique.slice(index, index + limits.maxBatchSize);
    const embedResult = await input.embedding.embed(
      {
        items: batch.map((mention) => ({
          text: buildEntityResolutionRepresentation(mention),
          kind: 'document' as const,
        })),
      },
      input.ctx,
    );

    batch.forEach((mention, batchIndex) => {
      const vector = embedResult.vectors[batchIndex];
      if (vector === undefined) {
        return;
      }
      vectorsByMentionId.set(mention.mentionId, vector);
      records.push({
        id: mention.mentionId,
        vector,
        metadata: {
          entityType: mention.type,
          surface: mention.surface,
          mentionId: mention.mentionId,
        },
      });
    });
  }

  if (records.length > 0) {
    await input.vectorStorage.upsert(collection, records, input.ctx);
  }

  return { collection, vectorsByMentionId };
}

export async function generateVectorNeighborCandidatePairs(input: {
  readonly mentions: readonly EntityResolutionMention[];
  readonly vectorsByMentionId: ReadonlyMap<string, readonly number[]>;
  readonly vectorStorage: VectorStorageProvider;
  readonly collection: string;
  readonly ctx: ProcessingContext;
  readonly neighborLimit?: number | undefined;
}): Promise<
  readonly {
    readonly left: EntityResolutionMention;
    readonly right: EntityResolutionMention;
  }[]
> {
  const unique = dedupeMentions(input.mentions);
  const limit = input.neighborLimit ?? DEFAULT_NEIGHBOR_LIMIT;
  const pairs = new Map<
    string,
    {
      readonly left: EntityResolutionMention;
      readonly right: EntityResolutionMention;
    }
  >();

  for (const mention of unique) {
    const vector = input.vectorsByMentionId.get(mention.mentionId);
    if (vector === undefined) {
      continue;
    }

    const matches = await input.vectorStorage.query(
      input.collection,
      {
        vector,
        limit: limit + 1,
        filter: {
          op: 'eq',
          field: { path: 'entityType' },
          value: mention.type,
        },
      },
      input.ctx,
    );

    for (const match of matches) {
      if (match.id === mention.mentionId) {
        continue;
      }
      const neighbor = unique.find((item) => item.mentionId === match.id);
      if (neighbor === undefined) {
        continue;
      }
      const left = uniqueMentionFromInput(mention);
      const right = uniqueMentionFromInput(neighbor);
      const key = mentionPairStableKey(left, right);
      if (!pairs.has(key)) {
        pairs.set(key, {
          left: {
            mentionId: left.mentionId,
            surface: left.surface,
            type: left.type,
            context: left.context,
          },
          right: {
            mentionId: right.mentionId,
            surface: right.surface,
            type: right.type,
            context: right.context,
          },
        });
      }
    }
  }

  return [...pairs.values()].sort((left, right) => {
    const leftKey = mentionPairStableKey(
      uniqueMentionFromInput(left.left),
      uniqueMentionFromInput(left.right),
    );
    const rightKey = mentionPairStableKey(
      uniqueMentionFromInput(right.left),
      uniqueMentionFromInput(right.right),
    );
    return leftKey.localeCompare(rightKey);
  });
}

export function lookupMentionVectors(
  left: UniqueEntityResolutionMention,
  right: UniqueEntityResolutionMention,
  vectorsByMentionId: ReadonlyMap<string, readonly number[]>,
):
  | {
      readonly leftVector: readonly number[];
      readonly rightVector: readonly number[];
    }
  | undefined {
  const leftVector = vectorsByMentionId.get(left.mentionId);
  const rightVector = vectorsByMentionId.get(right.mentionId);
  if (leftVector === undefined || rightVector === undefined) {
    return undefined;
  }
  return { leftVector, rightVector };
}
