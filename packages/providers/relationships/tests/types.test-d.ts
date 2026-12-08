import type { Provider } from '@caeher/knowledge-graph-contracts';
import { expectTypeOf, test } from 'vitest';

import type { StructuralRelationshipProvider } from '../src/index.js';

test('StructuralRelationshipProvider extiende Provider de relationship', () => {
  const provider = {
    name: 'demo-relationships',
    version: '1.0.0',
    kind: 'relationship',
    execution: 'local',
    capabilities: ['structural'],
    catalog: {} as StructuralRelationshipProvider['catalog'],
    extract: async () => ({
      documentId: 'x',
      chunkId: 'c',
      mentions: [],
    }),
    materializeNodes: async () => [],
  } satisfies StructuralRelationshipProvider;

  expectTypeOf(provider).toMatchTypeOf<Provider<'relationship'>>();
});
