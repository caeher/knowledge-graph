import { testProvider } from '@caeher/knowledge-graph-testing/vitest';

import { createCommunityProvider } from '../src/index.js';

testProvider('community', () => createCommunityProvider());
