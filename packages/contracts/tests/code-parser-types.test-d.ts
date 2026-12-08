import type { CodeParserProvider, Provider } from '../src/index.js';
import { expectTypeOf, test } from 'vitest';

test('CodeParserProvider extiende Provider de code-parser', () => {
  const provider = {
    name: 'demo',
    version: '0.0.1',
    kind: 'code-parser',
    execution: 'local',
<<<<<<< HEAD
    capabilities: ['tree-sitter', 'on-demand-grammars'],
    supportedExtensions: ['ts'],
=======
    capabilities: ['partial-parse', 'import-resolution'],
    languages: ['typescript'],
>>>>>>> 5c508b6aa92cc5999f0bc76fc8053c4067124e85
    canParse() {
      return true;
    },
    async parseFile() {
      return {
        filePath: 'a.ts',
        language: 'typescript',
<<<<<<< HEAD
        hasSyntaxError: false,
        symbols: [],
        references: [],
        warnings: [],
      };
    },
    async parseProject() {
      return {
        symbols: [],
        references: [],
        warnings: [],
        files: [],
      };
=======
        symbols: [],
        references: [],
        warnings: [],
        hasSyntaxError: false,
      };
    },
    async parseRepository() {
      return { symbols: [], references: [], warnings: [] };
>>>>>>> 5c508b6aa92cc5999f0bc76fc8053c4067124e85
    },
  } satisfies CodeParserProvider;

  expectTypeOf(provider).toMatchTypeOf<Provider<'code-parser'>>();
});
