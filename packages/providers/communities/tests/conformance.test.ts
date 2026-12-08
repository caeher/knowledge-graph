import { testProvider } from '@knowledge-graph/testing/vitest';

import { createCommunityProvider } from '../src/index.js';

testProvider('community', () => createCommunityProvider());
