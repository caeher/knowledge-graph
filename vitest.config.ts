import { defineConfig } from 'vitest/config';

// Imported by future package configs as well; each package owns its own tests.
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.tooling-fixtures/**',
      'tests/e2e/**',
      'tests/acceptance/**',
      'tests/compat/**',
    ],
    typecheck: { include: ['tests/**/*.test-d.ts'] },
    testTimeout: 60_000,
  },
});
