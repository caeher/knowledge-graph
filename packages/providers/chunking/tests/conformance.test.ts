import { testProvider } from '@caeher/knowledge-graph-testing/vitest';

import { createChunkingProvider } from '../src/index.js';

testProvider('chunking', () => createChunkingProvider());
