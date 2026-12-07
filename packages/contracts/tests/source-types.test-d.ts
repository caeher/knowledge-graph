import type { Provider, SourceProvider } from '../src/index.js';
import { expectTypeOf, test } from 'vitest';

test('SourceProvider extiende Provider de source', () => {
  const provider = {
    name: 'demo',
    version: '0.0.1',
    kind: 'source',
    execution: 'local',
    capabilities: ['batch'],
    async *list() {
      yield {
        locator: 'a.md',
        uri: 'file:///a.md',
      };
    },
    async read() {
      return {
        content: 'hello',
        mimeType: 'text/plain',
        byteLength: 5,
        checksum: 'abc',
        origin: { uri: 'file:///a.md' },
      };
    },
  } satisfies SourceProvider;

  expectTypeOf(provider).toMatchTypeOf<Provider<'source'>>();
});
