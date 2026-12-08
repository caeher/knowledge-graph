import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root,
  resolve: {
    alias: {
      '@caeher/knowledge-graph-integration-react': path.resolve(
        root,
        'src/index.ts',
      ),
      '@caeher/knowledge-graph-interaction-controller': path.resolve(
        root,
        '../../interaction-controller/dist/index.js',
      ),
      '@caeher/knowledge-graph-graph-view': path.resolve(
        root,
        '../../graph-view/dist/index.js',
      ),
      '@caeher/knowledge-graph-graph-model': path.resolve(
        root,
        '../../graph-model/dist/index.js',
      ),
      '@caeher/knowledge-graph-query-engine': path.resolve(
        root,
        '../../query-engine/dist/index.js',
      ),
      '@caeher/knowledge-graph-contracts': path.resolve(
        root,
        '../../contracts/dist/index.js',
      ),
    },
  },
  test: {
    testTimeout: 30_000,
    include: ['tests/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
    environment: 'node',
  },
});
