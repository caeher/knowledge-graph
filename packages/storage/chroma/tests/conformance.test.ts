import { testProvider } from '@caeher/knowledge-graph-testing/vitest';
import { describe, inject } from 'vitest';

import { createChromaStorage } from '../src/index.js';

const url = inject('chromaUrl');

// Sin Docker ni CHROMA_URL no hay servidor real contra el que probar.
describe.skipIf(url === '')('chroma', () => {
  const prefix = `kgt-${crypto.randomUUID()}`;
  testProvider('vector-storage', () => createChromaStorage({ url, prefix }), {
    name: 'chroma storage',
  });
});
