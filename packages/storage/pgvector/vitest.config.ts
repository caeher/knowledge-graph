import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
    typecheck: { include: ['tests/**/*.test-d.ts'] },
    testTimeout: 60_000,
    hookTimeout: 180_000,
    globalSetup: ['./tests/global-setup.ts'],
  },
});
