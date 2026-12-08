import type { CodeParserProvider, Provider } from '../src/index.js';
import { expectTypeOf, test } from 'vitest';

test('CodeParserProvider extiende Provider de code-parser', () => {
  const provider = {
    name: 'demo',
    version: '0.0.1',
    kind: 'code-parser',
    execution: 'local',
    capabilities: ['partial-parse', 'import-resolution'],
    languages: ['typescript'],
    canParse() {
      return true;
    },
    async parseFile() {
      return {
        filePath: 'a.ts',
        language: 'typescript',
        symbols: [],
        references: [],
        warnings: [],
        hasSyntaxError: false,
      };
    },
    async parseRepository() {
      return { symbols: [], references: [], warnings: [] };
    },
  } satisfies CodeParserProvider;

  expectTypeOf(provider).toMatchTypeOf<Provider<'code-parser'>>();
});
