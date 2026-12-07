import { describe, expect, it } from 'vitest';

import {
  KnowledgeGraphConfigurationError,
  assertEmbeddingVectorSpacesCompatible,
  embeddingVectorSpacesCompatible,
  requireEmbeddingVectorSpace,
  type Provider,
} from '../src/index.js';

describe('embedding vector space', () => {
  const embeddingA = {
    name: 'openai-a',
    version: '1.0.0',
    kind: 'embedding',
    execution: 'remote',
    capabilities: ['batch'] as const,
    embeddingVectorSpace: {
      model: 'text-embedding-3-small',
      dimensions: 1536,
      normalization: 'l2',
    },
  } satisfies Provider<'embedding'>;

  const embeddingB = {
    ...embeddingA,
    name: 'openai-b',
  } satisfies Provider<'embedding'>;

  const embeddingC = {
    ...embeddingA,
    name: 'ollama-b',
    embeddingVectorSpace: {
      model: 'nomic-embed-text',
      dimensions: 768,
      normalization: 'l2',
    },
  } satisfies Provider<'embedding'>;

  it('detects compatible spaces', () => {
    expect(
      embeddingVectorSpacesCompatible(
        embeddingA.embeddingVectorSpace!,
        embeddingB.embeddingVectorSpace!,
      ),
    ).toBe(true);
  });

  it('rejects incompatible spaces at configuration time', () => {
    expect(() =>
      assertEmbeddingVectorSpacesCompatible(
        embeddingA.embeddingVectorSpace!,
        embeddingC.embeddingVectorSpace!,
      ),
    ).toThrow(KnowledgeGraphConfigurationError);
  });

  it('requires embeddingVectorSpace on providers used in fallback', () => {
    const missing = {
      ...embeddingA,
      name: 'missing-space',
      embeddingVectorSpace: undefined,
    } satisfies Provider<'embedding'>;

    expect(() => requireEmbeddingVectorSpace(missing)).toThrow(
      KnowledgeGraphConfigurationError,
    );
  });
});
