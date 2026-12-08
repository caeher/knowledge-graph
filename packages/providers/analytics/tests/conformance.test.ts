import { testProvider } from '@caeher/knowledge-graph-testing/vitest';

import { createAnalyticsProvider } from '../src/index.js';

testProvider('analytics', () => createAnalyticsProvider());
