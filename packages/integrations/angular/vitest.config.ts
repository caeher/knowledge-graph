import path from 'node:path';

import { defineConfig } from 'vitest/config';

const root = import.meta.dirname;

export default defineConfig({
  root,
  resolve: {
    alias: {
      '@caeher/knowledge-graph-integration-angular': path.resolve(
        root,
        'src/index.ts',
      ),
    },
  },
  test: {
    testTimeout: 60_000,
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
