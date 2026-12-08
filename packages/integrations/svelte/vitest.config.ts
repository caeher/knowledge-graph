import path from 'node:path';

import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

const root = import.meta.dirname;
const alias = {
  '@caeher/knowledge-graph-integration-svelte': path.resolve(
    root,
    'src/index.ts',
  ),
};

// Svelte tiene una implementación para el navegador y otra para el servidor.
export default defineConfig({
  root,
  test: {
    projects: [
      {
        root,
        plugins: [svelte({ configFile: false })],
        resolve: { alias, conditions: ['browser'] },
        test: {
          name: 'client',
          environment: 'jsdom',
          testTimeout: 60_000,
          include: ['tests/**/*.test.ts'],
          exclude: ['tests/server.test.ts'],
        },
      },
      {
        root,
        plugins: [svelte({ configFile: false })],
        resolve: { alias },
        test: {
          name: 'server',
          environment: 'node',
          testTimeout: 60_000,
          include: ['tests/server.test.ts'],
        },
      },
    ],
  },
});
