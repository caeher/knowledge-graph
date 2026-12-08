import { defineLayoutConformanceSuite } from '@knowledge-graph/testing';

import { createBasicLayoutProvider } from '../src/index.js';

for (const algorithm of [
  'circular',
  'radial',
  'hierarchical',
  'grid',
] as const) {
  defineLayoutConformanceSuite({
    suiteName: `conformidad de ${algorithm}`,
    create: () => createBasicLayoutProvider(),
    input: (base) => ({ ...base, algorithm }),
  });
}
