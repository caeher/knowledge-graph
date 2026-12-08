import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  test: { testTimeout: 60_000, include: ['tests/**/*.test.ts'] },
});
