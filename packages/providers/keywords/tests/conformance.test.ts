import { testProvider } from '@caeher/knowledge-graph-testing/vitest';

import { createKeywordProvider } from '../src/index.js';

testProvider('keyword', () => createKeywordProvider());
