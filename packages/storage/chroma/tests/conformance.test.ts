import { defineVectorStorageConformanceSuite } from '@knowledge-graph/testing';
import { describe, inject } from 'vitest';

import { createChromaStorage } from '../src/index.js';

const url = inject('chromaUrl');

// Sin Docker ni CHROMA_URL no hay servidor real contra el que probar.
describe.skipIf(url === '')('chroma', () => {
  const prefix = `kgt-${crypto.randomUUID()}`;
  defineVectorStorageConformanceSuite({
    suiteName: 'chroma storage',
    factory: { create: () => createChromaStorage({ url, prefix }) },
  });
});
