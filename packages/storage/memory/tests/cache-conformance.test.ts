import { testProvider } from '@caeher/knowledge-graph-testing/vitest';

import { createInMemoryCache } from '../src/index.js';

testProvider('cache', () => createInMemoryCache(), { name: 'in-memory cache' });
