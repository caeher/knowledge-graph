import type { DocumentParserProvider, Provider } from '../src/index.js';
import { expectTypeOf, test } from 'vitest';

test('DocumentParserProvider extiende Provider de parser', () => {
  const provider = {
    name: 'demo',
    version: '0.0.1',
    kind: 'parser',
    execution: 'local',
    capabilities: ['markdown'],
    canParse() {
      return true;
    },
    async parse() {
      return {
        document: {
          sourceLength: 0,
          metadata: {},
          blocks: [],
          sections: [],
          links: [],
          tags: [],
        },
        warnings: [],
      };
    },
  } satisfies DocumentParserProvider;

  expectTypeOf(provider).toMatchTypeOf<Provider<'parser'>>();
});
