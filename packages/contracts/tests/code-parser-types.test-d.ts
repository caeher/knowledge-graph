import type { CodeParserProvider, Provider } from '../src/index.js';
import { expectTypeOf, test } from 'vitest';

test('CodeParserProvider extiende Provider de code-parser', () => {
  const provider = {
    name: 'demo',
    version: '0.0.1',
    kind: 'code-parser',
    execution: 'local',
    capabilities: ['tree-sitter', 'on-demand-grammars'],
    supportedExtensions: ['ts'],
    canParse() {
      return true;
    },
    async parseFile() {
      return {
        filePath: 'a.ts',
        language: 'typescript',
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
    },
  } satisfies CodeParserProvider;

  expectTypeOf(provider).toMatchTypeOf<Provider<'code-parser'>>();
});
