import type { Provider } from '@caeher/knowledge-graph-contracts';
import { expectTypeOf, test } from 'vitest';

import type { ChunkingProvider } from '../src/index.js';

test('ChunkingProvider extiende Provider de chunking', () => {
  const provider = {
    name: 'demo-chunking',
    version: '1.0.0',
    kind: 'chunking',
    execution: 'local',
    capabilities: ['normalization', 'fixed-size', 'recursive', 'semantic'],
    chunk: async () => ({
      normalized: {
        text: '',
        originalIndices: [],
        detectedLanguage: 'und',
      },
      chunks: [],
    }),
  } satisfies ChunkingProvider;

  expectTypeOf(provider).toMatchTypeOf<Provider<'chunking'>>();
});
