import { testProvider } from '@caeher/knowledge-graph-testing/vitest';

import { createMapVectorStorage } from '../src/map-vector-storage.js';

testProvider('vector-storage', createMapVectorStorage);
