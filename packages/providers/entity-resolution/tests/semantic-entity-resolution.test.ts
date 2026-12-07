import {
  createDeterministicEmbeddingProvider,
  createRecordedLlmProvider,
  type ProcessingContext,
} from '@knowledge-graph/contracts';
import { createInMemoryVectorStorage } from '@knowledge-graph/storage-memory';
import { describe, expect, it } from 'vitest';

import { EntityAliasRegistry } from '../src/entity-alias-registry.js';
import type { EntityResolutionMention } from '../src/entity-resolution-types.js';
import { uniqueMentionFromInput } from '../src/entity-resolution-mention-blocking.js';
import {
  ENTITY_RESOLUTION_SEMANTIC_EVALUATION_PAIRS,
  createSemanticEntityResolutionProvider,
  measureEntityResolutionEvaluation,
} from '../src/index.js';
import { scoreEntityResolutionSemanticPair } from '../src/score-entity-resolution-semantic-pair.js';
import {
  embedEntityResolutionMentions,
  lookupMentionVectors,
} from '../src/semantic-entity-resolution-vectors.js';

const EMBEDDING_SPACE = {
  model: 'deterministic-entity-resolution',
  dimensions: 32,
  normalization: 'unit' as const,
};

function createTestContext(): ProcessingContext {
  const noop = () => {};
  return {
    executionId: 'entity-resolution-semantic-test',
    workspace: { root: 'entity-resolution-semantic-test' },
    signal: new AbortController().signal,
    logger: { debug: noop, info: noop, warn: noop, error: noop },
  };
}

const testContext = createTestContext();

function uniqueMentionsFromPairs(): readonly EntityResolutionMention[] {
  const byId = new Map<
    string,
    (typeof ENTITY_RESOLUTION_SEMANTIC_EVALUATION_PAIRS)[0]['left']
  >();
  for (const pair of ENTITY_RESOLUTION_SEMANTIC_EVALUATION_PAIRS) {
    byId.set(pair.left.mentionId, pair.left);
    byId.set(pair.right.mentionId, pair.right);
  }
  return [...byId.values()];
}

function createTestSemanticProvider() {
  return createSemanticEntityResolutionProvider({
    embedding: createDeterministicEmbeddingProvider({
      space: EMBEDDING_SPACE,
    }),
    vectorStorage: createInMemoryVectorStorage(),
    thresholds: {
      perType: {
        concept: { merge: 0.75, review: 0.6 },
        technology: { merge: 0.75, review: 0.6 },
      },
    },
  });
}

describe('semantic entity resolution', () => {
  it('keeps Mercurio planet and chemical element separate', async () => {
    const provider = createTestSemanticProvider();
    const result = await provider.resolveMentions(
      [
        {
          mentionId: 'planet',
          surface: 'Mercurio',
          type: 'concept',
          context: 'El planeta Mercurio orbita muy cerca del Sol.',
        },
        {
          mentionId: 'element',
          surface: 'Mercurio',
          type: 'concept',
          context: 'El mercurio químico es un metal pesado líquido.',
        },
      ],
      testContext,
    );
    expect(result.clusters).toHaveLength(2);
  });

  it('does not merge React and Vue on vector similarity alone', async () => {
    const provider = createTestSemanticProvider();
    const result = await provider.resolveMentions(
      [
        {
          mentionId: 'react',
          surface: 'React',
          type: 'technology',
          context: 'React usa un virtual DOM.',
        },
        {
          mentionId: 'vue',
          surface: 'Vue',
          type: 'technology',
          context: 'Vue ofrece reactividad progresiva.',
        },
      ],
      testContext,
    );
    expect(result.clusters).toHaveLength(2);
  });

  it('uses any vector storage provider for neighbor search', async () => {
    const vectorStorage = createInMemoryVectorStorage({
      capabilities: ['exact-search', 'pre-filter'],
    });
    const provider = createSemanticEntityResolutionProvider({
      embedding: createDeterministicEmbeddingProvider({
        space: EMBEDDING_SPACE,
      }),
      vectorStorage,
    });
    const result = await provider.resolveMentions(
      uniqueMentionsFromPairs(),
      testContext,
    );
    expect(result.clusters.length).toBeGreaterThan(0);
  });

  it('meets labeled evaluation precision and coverage in CI', async () => {
    const provider = createTestSemanticProvider();
    const registry = EntityAliasRegistry.fromDictionary([]);
    const { vectorsByMentionId } = await embedEntityResolutionMentions({
      mentions: uniqueMentionsFromPairs(),
      embedding: createDeterministicEmbeddingProvider({
        space: EMBEDDING_SPACE,
      }),
      vectorStorage: createInMemoryVectorStorage(),
      ctx: testContext,
    });

    const metrics = measureEntityResolutionEvaluation({
      pairs: ENTITY_RESOLUTION_SEMANTIC_EVALUATION_PAIRS,
      predict: (pair) => {
        const left = uniqueMentionFromInput(pair.left);
        const right = uniqueMentionFromInput(pair.right);
        const vectors = lookupMentionVectors(left, right, vectorsByMentionId);
        expect(vectors).toBeDefined();
        const scored = scoreEntityResolutionSemanticPair({
          left,
          right,
          leftVector: vectors!.leftVector,
          rightVector: vectors!.rightVector,
          registry,
          neverMerge: new Set(),
          fuzzyGuard: { shortAcronymMaxLength: 3 },
          characterNgramSize: 2,
        });
        return provider.decide(scored);
      },
    });

    expect(metrics.pairCount).toBe(
      ENTITY_RESOLUTION_SEMANTIC_EVALUATION_PAIRS.length,
    );
    expect(metrics.precision).toBeGreaterThanOrEqual(0.99);
    expect(metrics.coverage).toBeGreaterThanOrEqual(0.99);
  });

  it('optionally verifies doubtful pairs with a recorded LLM', async () => {
    const llm = createRecordedLlmProvider({
      queue: [
        {
          structured: {
            rawText: '{"decision":"merge"}',
            parsed: { decision: 'merge' },
            usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
            finishReason: 'stop',
          },
        },
      ],
    });
    const provider = createSemanticEntityResolutionProvider({
      embedding: createDeterministicEmbeddingProvider({
        space: EMBEDDING_SPACE,
      }),
      vectorStorage: createInMemoryVectorStorage(),
      llm,
      llmVerification: { enabled: true },
      thresholds: {
        perType: {
          concept: { merge: 0.99, review: 0.5 },
        },
      },
    });

    expect(provider.capabilities).toContain('llm-verify');
    const result = await provider.resolveMentions(
      [
        {
          mentionId: 'a',
          surface: 'Saturno',
          type: 'concept',
          context: 'Saturno es un planeta con anillos.',
        },
        {
          mentionId: 'b',
          surface: 'Saturn',
          type: 'concept',
          context: 'Saturn is a ringed planet in the solar system.',
        },
      ],
      testContext,
    );
    expect(result.clusters.length).toBeGreaterThanOrEqual(1);
  });
});
