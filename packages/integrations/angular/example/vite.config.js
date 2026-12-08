import path from 'node:path';

import { defineConfig } from 'vite';

export default defineConfig({
  resolve: {
    alias: {
      '@caeher/knowledge-graph-integration-angular': path.resolve(
        import.meta.dirname,
        '../dist/index.js',
      ),
    },
  },
});
