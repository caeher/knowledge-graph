import type {
  EmbeddingProvider,
  LlmProvider,
  ProcessingContext,
  VectorStorageProvider,
} from '@knowledge-graph/contracts';

import { EntityAliasRegistry } from './entity-alias-registry.js';
import {
  createEntityResolutionProvider,
  type CreateEntityResolutionProviderOptions,
} from './create-entity-resolution-provider.js';
import {
  generateMentionBlockingCandidatePairs,
  mentionPairStableKey,
  uniqueMentionFromInput,
  type UniqueEntityResolutionMention,
} from './entity-resolution-mention-blocking.js';
import type { EntityResolutionProvider } from './entity-resolution-provider.js';
import type {
  EntityResolutionDecision,
  EntityResolutionMention,
  EntityResolutionPairDecision,
  EntityResolutionResult,
  EntityResolutionScoredPair,
  EntityResolutionSignalWeights,
} from './entity-resolution-types.js';
import { EntityResolutionThresholdResolver } from './entity-resolution-thresholds.js';
import {
  buildNeverMergeKey,
  type FuzzyMergeGuardOptions,
} from './fuzzy-merge-guards.js';
import { resolveSemanticEntityClusters } from './resolve-semantic-entity-clusters.js';
import { scoreEntityResolutionSemanticPair } from './score-entity-resolution-semantic-pair.js';
import type { SemanticEntityResolutionGuardOptions } from './semantic-entity-resolution-guards.js';
import {
  embedEntityResolutionMentions,
  generateVectorNeighborCandidatePairs,
  lookupMentionVectors,
} from './semantic-entity-resolution-vectors.js';
import { verifyEntityResolutionWithLlm } from './verify-entity-resolution-llm.js';

export interface SemanticEntityResolutionLlmVerificationOptions {
  readonly enabled: boolean;
  readonly model?: string | undefined;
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

function mergeCandidatePairs(
  mentions: readonly EntityResolutionMention[],
  neighborPairs: readonly {
    readonly left: EntityResolutionMention;
    readonly right: EntityResolutionMention;
  }[],
): readonly {
  readonly left: EntityResolutionMention;
  readonly right: EntityResolutionMention;
}[] {
  const blockingPairs = generateMentionBlockingCandidatePairs(mentions);
  const pairs = new Map<
    string,
    {
      readonly left: EntityResolutionMention;
      readonly right: EntityResolutionMention;
    }
  >();

  for (const pair of [...blockingPairs, ...neighborPairs]) {
    const key = mentionPairStableKey(
      uniqueMentionFromInput(pair.left),
      uniqueMentionFromInput(pair.right),
    );
    if (!pairs.has(key)) {
      pairs.set(key, pair);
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

function buildSemanticResolverContext(
  options: CreateSemanticEntityResolutionProviderOptions,
) {
  const registry = EntityAliasRegistry.fromDictionary(options.dictionary ?? []);
  const neverMerge = new Set<string>();
  for (const pair of options.neverMergePairs ?? []) {
    neverMerge.add(buildNeverMergeKey(pair.left, pair.right));
  }
  const fuzzyGuard: FuzzyMergeGuardOptions = {
    shortAcronymMaxLength: options.shortAcronymMaxLength ?? 3,
  };
  const characterNgramSize = options.characterNgramSize ?? 2;
  const thresholdResolver = new EntityResolutionThresholdResolver(
    options.thresholds,
  );

  return {
    registry,
    neverMerge,
    fuzzyGuard,
    characterNgramSize,
    thresholdResolver,
    signalWeights: options.signalWeights,
    semanticGuards: options.semanticGuards,
  };
}

export function createSemanticEntityResolutionProvider(
  options: CreateSemanticEntityResolutionProviderOptions,
): SemanticEntityResolutionProvider {
  const base = createEntityResolutionProvider(options);
  const context = buildSemanticResolverContext(options);

  function decideSemantic(
    scored: EntityResolutionScoredPair,
    forcedMerges?: ReadonlySet<string>,
  ): EntityResolutionDecision {
    const left = uniqueMentionFromInput(scored.left as EntityResolutionMention);
    const right = uniqueMentionFromInput(
      scored.right as EntityResolutionMention,
    );
    const pairKey = mentionPairStableKey(left, right);
    if (forcedMerges?.has(pairKey) === true) {
      return 'merge';
    }
    if (scored.aliasMatch || scored.exactMatch) {
      return 'merge';
    }
    if (scored.homonymBlocked || scored.fuzzyBlocked) {
      return 'separate';
    }
    const thresholds = context.thresholdResolver.thresholdsFor(
      scored.left.type,
    );
    if (scored.score >= thresholds.merge) {
      return 'merge';
    }
    if (scored.score >= thresholds.review) {
      return 'review';
    }
    return 'separate';
  }

  function scoreMentionPair(
    left: UniqueEntityResolutionMention,
    right: UniqueEntityResolutionMention,
    vectorsByMentionId: ReadonlyMap<string, readonly number[]>,
  ): EntityResolutionScoredPair {
    const vectors = lookupMentionVectors(left, right, vectorsByMentionId);
    if (vectors === undefined) {
      throw new Error(
        `Missing embedding vectors for mention pair ${left.mentionId} / ${right.mentionId}.`,
      );
    }
    return scoreEntityResolutionSemanticPair({
      left,
      right,
      leftVector: vectors.leftVector,
      rightVector: vectors.rightVector,
      registry: context.registry,
      neverMerge: context.neverMerge,
      fuzzyGuard: context.fuzzyGuard,
      characterNgramSize: context.characterNgramSize,
      signalWeights: context.signalWeights,
      semanticGuards: context.semanticGuards,
    });
  }

  const llmEnabled =
    options.llm !== undefined && options.llmVerification?.enabled === true;
  const capabilities: EntityResolutionProvider['capabilities'] = llmEnabled
    ? ['semantic', 'llm-verify']
    : ['semantic'];

  return {
    ...base,
    capabilities,

    async resolveMentions(
      mentions: readonly EntityResolutionMention[],
      processingCtx: ProcessingContext,
    ): Promise<EntityResolutionResult> {
      const { collection, vectorsByMentionId } =
        await embedEntityResolutionMentions({
          mentions,
          embedding: options.embedding,
          vectorStorage: options.vectorStorage,
          ctx: processingCtx,
          collectionName: options.collectionName,
        });

      const neighborPairs = await generateVectorNeighborCandidatePairs({
        mentions,
        vectorsByMentionId,
        vectorStorage: options.vectorStorage,
        collection,
        ctx: processingCtx,
        neighborLimit: options.neighborLimit,
      });

      const mentionPairs = mergeCandidatePairs(mentions, neighborPairs);
      const forcedMerges = new Set<string>();

      let result = resolveSemanticEntityClusters(mentions, {
        registry: context.registry,
        pairs: mentionPairs,
        decide: (scored) => decideSemantic(scored),
        scorePair: (left, right) =>
          scoreMentionPair(left, right, vectorsByMentionId),
      });

      if (llmEnabled && result.pendingReview.length > 0) {
        const stillPending: EntityResolutionPairDecision[] = [];
        for (const pending of result.pendingReview) {
          const llmDecision = await verifyEntityResolutionWithLlm(
            pending.scored,
            { llm: options.llm!, model: options.llmVerification?.model },
            processingCtx,
          );
          if (llmDecision === 'merge') {
            forcedMerges.add(
              mentionPairStableKey(
                uniqueMentionFromInput(
                  pending.scored.left as EntityResolutionMention,
                ),
                uniqueMentionFromInput(
                  pending.scored.right as EntityResolutionMention,
                ),
              ),
            );
            continue;
          }
          stillPending.push({ scored: pending.scored, decision: llmDecision });
        }

        if (forcedMerges.size > 0) {
          result = resolveSemanticEntityClusters(mentions, {
            registry: context.registry,
            pairs: mentionPairs,
            decide: (scored) => decideSemantic(scored, forcedMerges),
            scorePair: (left, right) =>
              scoreMentionPair(left, right, vectorsByMentionId),
          });
        }

        result = { clusters: result.clusters, pendingReview: stillPending };
      }

      return result;
    },
  };
}
