import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root,
  resolve: {
    alias: {
      '@knowledge-graph/integration-react': path.resolve(root, 'src/index.ts'),
      '@knowledge-graph/interaction-controller': path.resolve(
        root,
        '../../interaction-controller/dist/index.js',
      ),
      '@knowledge-graph/graph-view': path.resolve(
        root,
        '../../graph-view/dist/index.js',
      ),
      '@knowledge-graph/graph-model': path.resolve(
        root,
        '../../graph-model/dist/index.js',
      ),
      '@knowledge-graph/query-engine': path.resolve(
        root,
        '../../query-engine/dist/index.js',
      ),
      '@knowledge-graph/contracts': path.resolve(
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
