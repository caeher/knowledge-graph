import path from 'node:path';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': import.meta.dirname,
      // Next.js lo sustituye al compilar; fuera de él siempre lanza un error.
      'server-only': path.join(import.meta.dirname, 'tests/server-only.ts'),
    },
  },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60_000 },
});
