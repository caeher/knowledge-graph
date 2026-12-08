import { testProvider } from '@caeher/knowledge-graph-testing/vitest';

import { createBasicLayoutProvider } from '../src/index.js';

for (const algorithm of [
  'circular',
  'radial',
  'hierarchical',
  'grid',
] as const) {
  testProvider('layout', () => createBasicLayoutProvider(), {
    name: `conformidad de ${algorithm}`,
    input: (base) => ({ ...base, algorithm }),
  });
}
