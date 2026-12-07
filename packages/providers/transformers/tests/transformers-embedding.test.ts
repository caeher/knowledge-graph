import {
  KnowledgeGraphConfigurationError,
  KnowledgeGraphValidationError,
  type ProcessingContext,
} from '@knowledge-graph/contracts';
import { defineEmbeddingConformanceSuite } from '@knowledge-graph/testing';
import { describe, expect, it } from 'vitest';

import { createTransformersEmbeddingProvider } from '../src/create-transformers-embedding-provider.js';
import type {
  TransformersEmbeddingRuntime,
  TransformersEmbedRuntimeInput,
} from '../src/transformers-embedding-types.js';

const TEST_DIMENSIONS = 8;

function vectorForText(text: string): number[] {
  const values: number[] = [];
  for (let index = 0; index < TEST_DIMENSIONS; index += 1) {
    const code = text.charCodeAt(index % Math.max(text.length, 1)) ?? 0;
    values.push(((code + index * 5) % 251) / 125.5 - 1);
  }
  return values;
}

export const observedTransformersEmbeddingKinds: ('document' | 'query')[] = [];

function createStubRuntime(): TransformersEmbeddingRuntime {
  return {
    async embed(input: TransformersEmbedRuntimeInput) {
      return input.texts.map((text) => {
        if (text.startsWith('q:')) {
          observedTransformersEmbeddingKinds.push('query');
        } else {
          observedTransformersEmbeddingKinds.push('document');
        }
        return vectorForText(text);
      });
    },
  };
}

const testContext: ProcessingContext = {
  signal: new AbortController().signal,
  workspace: { root: 'test' },
  executionId: 'exec-transformers-embedding',
  logger: {
    debug() {},
    info() {},
    warn() {},
    error() {},
  },
};

defineEmbeddingConformanceSuite({
  suiteName: 'Transformers.js EmbeddingProvider',
  factory: {
    create() {
      observedTransformersEmbeddingKinds.length = 0;
      return {
        provider: createTransformersEmbeddingProvider({
          embeddingVectorSpace: {
            model: 'stub-minilm',
            dimensions: TEST_DIMENSIONS,
            normalization: 'none',
          },
          documentPrefix: 'd:',
          queryPrefix: 'q:',
          runtime: createStubRuntime(),
          allowModelDownload: false,
        }),
        observability: {
          get observedKinds(): readonly ('document' | 'query')[] {
            return observedTransformersEmbeddingKinds;
          },
          reset() {
            observedTransformersEmbeddingKinds.length = 0;
          },
        },
      };
    },
  },
});

describe('createTransformersEmbeddingProvider', () => {
  it('rechaza embed sin runtime cuando allowModelDownload es false', async () => {
    const provider = createTransformersEmbeddingProvider({
      embeddingVectorSpace: {
        model: 'stub',
        dimensions: TEST_DIMENSIONS,
        normalization: 'none',
      },
      allowModelDownload: false,
    });
    await expect(
      provider.embed(
        { items: [{ text: 'hola', kind: 'document' }] },
        testContext,
      ),
    ).rejects.toBeInstanceOf(KnowledgeGraphConfigurationError);
  });

  it('falla si el texto supera maxCharacters y la política es fail', async () => {
    const provider = createTransformersEmbeddingProvider({
      embeddingVectorSpace: {
        model: 'stub',
        dimensions: TEST_DIMENSIONS,
        normalization: 'none',
      },
      runtime: createStubRuntime(),
      maxCharacters: 2,
      lengthPolicy: 'fail',
    });
    await expect(
      provider.embed(
        { items: [{ text: 'tres', kind: 'document' }] },
        testContext,
      ),
    ).rejects.toBeInstanceOf(KnowledgeGraphValidationError);
  });
});
