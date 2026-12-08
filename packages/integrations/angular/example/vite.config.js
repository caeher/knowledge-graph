import path from 'node:path';

import { defineConfig } from 'vite';

export default defineConfig({
  resolve: {
    alias: {
      '@knowledge-graph/integration-angular': path.resolve(
        import.meta.dirname,
        '../dist/index.js',
      ),
    },
  },
});
