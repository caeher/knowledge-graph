import type { Provider } from '@caeher/knowledge-graph-contracts';
import { expectTypeOf, test } from 'vitest';

import type { SimilarityProvider } from '../src/index.js';

test('SimilarityProvider extiende Provider de similarity', () => {
  const provider = {
    name: 'demo-similarity',
    version: '1.0.0',
    kind: 'similarity',
    execution: 'local',
    capabilities: [],
    scoreRange: { min: 0, max: 1 },
    compare: () => 0,
    scoreCandidates: () => [],
  } satisfies SimilarityProvider<string>;

  expectTypeOf(provider).toMatchTypeOf<Provider<'similarity'>>();
});
