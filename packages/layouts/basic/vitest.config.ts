import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@knowledge-graph/graph-model': path.resolve(
        root,
        '../../graph-model/dist/index.js',
      ),
      '@knowledge-graph/contracts': path.resolve(
        root,
        '../../contracts/dist/index.js',
      ),
      '@knowledge-graph/event-system': path.resolve(
        root,
        '../../event-system/dist/index.js',
      ),
    },
  },
  test: {
    testTimeout: 30_000,
    include: ['tests/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
  },
});
