import { testProvider } from '@knowledge-graph/testing/vitest';

import { createKeywordProvider } from '../src/index.js';

testProvider('keyword', () => createKeywordProvider());
