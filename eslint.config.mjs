import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import boundaries from './tooling/eslint-boundaries.mjs';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      '**/.turbo/**',
      '.tooling-fixtures/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{js,mjs,cjs,ts,mts,cts,tsx}'],
    plugins: { architecture: boundaries },
    rules: { 'architecture/core-boundaries': 'error' },
  },
);
