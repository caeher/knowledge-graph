import type { Provider } from '@caeher/knowledge-graph-contracts';
import { expectTypeOf, test } from 'vitest';

import type { EntityProvider } from '@caeher/knowledge-graph-contracts';

test('EntityProvider extiende Provider de entity', () => {
  const provider = {
    name: 'demo-entities',
    version: '1.0.0',
    kind: 'entity',
    execution: 'local',
    capabilities: ['dictionary'],
    extract: async () => ({
      documentId: 'doc',
      chunkId: 'chunk',
      mentions: [],
    }),
  } satisfies EntityProvider;

  expectTypeOf(provider).toMatchTypeOf<Provider<'entity'>>();
});
