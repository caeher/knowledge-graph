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
      '**/.next/**',
      '**/next-env.d.ts',
      '**/test-results/**',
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
  {
    // Las aplicaciones y los ejemplos usan la librería como cualquier proyecto externo.
    files: ['{apps,examples}/**/*.{js,mjs,ts,mts,tsx}'],
    rules: { 'architecture/public-api': 'error' },
  },
);
