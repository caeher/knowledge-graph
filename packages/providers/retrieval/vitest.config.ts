import { defineConfig, mergeConfig } from 'vitest/config';
import base from '../../../vitest.config.js';

export default mergeConfig(
  base,
  defineConfig({
    test: {
      testTimeout: 30_000,
      include: ['tests/**/*.test.ts'],
      typecheck: { include: ['tests/**/*.test-d.ts'] },
    },
  }),
);
