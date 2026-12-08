import path from 'node:path';

import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [svelte({ configFile: false })],
  resolve: {
    alias: {
      '@caeher/knowledge-graph-integration-svelte': path.resolve(
        import.meta.dirname,
        '../dist/index.js',
      ),
    },
  },
});
