import { expectTypeOf, test } from 'vitest';

import type {
  EmbeddingProvider,
  EmbeddingTextKind,
  Provider,
} from '../src/index.js';

test('EmbeddingProvider extiende Provider de embedding', () => {
  const sample = {
    name: 'demo',
    version: '1.0.0',
    kind: 'embedding',
    execution: 'local',
    capabilities: ['batch'],
    embeddingVectorSpace: {
      model: 'test-model',
      dimensions: 8,
      normalization: 'l2',
    },
    async embed() {
      return { model: 'test-model', vectors: [] };
    },
  } satisfies EmbeddingProvider;

  expectTypeOf(sample).toExtend<Provider<'embedding'>>();
  expectTypeOf<EmbeddingTextKind>().toEqualTypeOf<'document' | 'query'>();
});
