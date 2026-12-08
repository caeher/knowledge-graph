import type {
  EmbeddingProvider,
  LlmProvider,
  ProcessingContext,
  VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';

import {
  createEntityResolutionProvider,
  resolveScoringOptions,
  type CreateEntityResolutionProviderOptions,
} from './create-entity-resolution-provider.js';
import {
  blockingCandidatePairs,
  dedupeMentions,
  pairStableKey,
  type UniqueEntityResolutionMention,
} from './entity-resolution-blocking.js';
import type { EntityResolutionProvider } from './entity-resolution-provider.js';
import type {
  EntityResolutionMention,
  EntityResolutionResult,
  EntityResolutionSignalWeights,
} from './entity-resolution-types.js';
import {
  buildClusters,
  clusterItems,
  pendingReviews,
  type DecidedPair,
} from './resolve-entity-clusters.js';
import { scoreEntityResolutionSemanticPair } from './score-entity-resolution-pair.js';
import {
  resolveEntityResolutionSignalWeights,
  resolveSemanticEntityResolutionGuards,
  type SemanticEntityResolutionGuardOptions,
} from './semantic-entity-resolution-guards.js';
import {
  embedEntityResolutionMentions,
  findNeighborPairs,
} from './semantic-entity-resolution-vectors.js';
import { verifyEntityResolutionWithLlm } from './verify-entity-resolution-llm.js';

const DEFAULT_MAX_LLM_PAIRS = 100;

export interface SemanticEntityResolutionLlmVerificationOptions {
  readonly enabled: boolean;
  readonly model?: string | undefined;
  /** Máximo de consultas por resolución; el resto queda para revisión (100). */
  readonly maxPairs?: number | undefined;
}

export interface CreateSemanticEntityResolutionProviderOptions extends CreateEntityResolutionProviderOptions {
  readonly embedding: EmbeddingProvider;
  readonly vectorStorage: VectorStorageProvider;
  readonly collectionName?: string | undefined;
  readonly neighborLimit?: number | undefined;
  readonly signalWeights?: Partial<EntityResolutionSignalWeights> | undefined;
  readonly semanticGuards?:
    Partial<SemanticEntityResolutionGuardOptions> | undefined;
  readonly llm?: LlmProvider | undefined;
  readonly llmVerification?:
    SemanticEntityResolutionLlmVerificationOptions | undefined;
}

export interface SemanticEntityResolutionProvider extends EntityResolutionProvider {
  /**
   * Resuelve menciones con contexto usando vecinos vectoriales y señales combinadas.
   */
  resolveMentions(
    mentions: readonly EntityResolutionMention[],
    ctx: ProcessingContext,
  ): Promise<EntityResolutionResult>;
}

export function createSemanticEntityResolutionProvider(
  options: CreateSemanticEntityResolutionProviderOptions,
): SemanticEntityResolutionProvider {
  const base = createEntityResolutionProvider(options);
  const scoring = {
    ...resolveScoringOptions(options),
    weights: resolveEntityResolutionSignalWeights(options.signalWeights),
    guards: resolveSemanticEntityResolutionGuards(options.semanticGuards),
  };
  const llm =
    options.llmVerification?.enabled === true ? options.llm : undefined;

  async function decidePairs(
    mentions: readonly UniqueEntityResolutionMention[],
    ctx: ProcessingContext,
  ): Promise<DecidedPair<UniqueEntityResolutionMention>[]> {
    const vectors = await embedEntityResolutionMentions(
      mentions,
      options.embedding,
      ctx,
    );
    const neighbors = await findNeighborPairs({
      mentions,
      vectors,
      embedding: options.embedding,
      vectorStorage: options.vectorStorage,
      ctx,
      collectionName: options.collectionName,
      neighborLimit: options.neighborLimit,
    });
    const candidates = new Map(
      [...blockingCandidatePairs(mentions), ...neighbors].map((pair) => [
        pairStableKey(pair),
        pair,
      ]),
    );
    return [...candidates.values()].map(({ left, right }) => {
      const scored = scoreEntityResolutionSemanticPair(
        left,
        right,
        {
          left: vectors.get(left.mentionId)!,
          right: vectors.get(right.mentionId)!,
        },
        scoring,
      );
      return { left, right, scored, decision: base.decide(scored) };
    });
  }

  return {
    ...base,
    capabilities: llm === undefined ? ['semantic'] : ['semantic', 'llm-verify'],

    async resolveMentions(input, ctx) {
      const mentions = dedupeMentions(input);
      const pairs = await decidePairs(mentions, ctx);
      const clusters = clusterItems(mentions, pairs, scoring);

      if (llm !== undefined) {
        const doubtful = pendingReviews(clusters, pairs).slice(
          0,
          options.llmVerification?.maxPairs ?? DEFAULT_MAX_LLM_PAIRS,
        );
        for (const { left, right } of doubtful) {
          // Una respuesta anterior puede haber resuelto ya este par.
          if (
            clusters.find(left.stableKey) === clusters.find(right.stableKey) ||
            !clusters.canJoin(left.stableKey, right.stableKey)
          ) {
            continue;
          }
          const decision = await verifyEntityResolutionWithLlm(
            left,
            right,
            { llm, model: options.llmVerification?.model },
            ctx,
          );
          if (decision === 'merge') {
            clusters.join(left.stableKey, right.stableKey);
          } else if (decision === 'separate') {
            clusters.separate(left.stableKey, right.stableKey);
          }
        }
      }

      return {
        clusters: buildClusters(mentions, clusters, scoring.registry),
        pendingReview: pendingReviews(clusters, pairs).map(
          ({ scored, decision }) => ({ scored, decision }),
        ),
      };
    },
  };
}
