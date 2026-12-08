import type {
  CodeParserProvider,
  Provider,
} from '@caeher/knowledge-graph-contracts';
import { expectTypeOf, test } from 'vitest';

import { createTreeSitterCodeParserProvider } from '../src/index.js';

test('the tree-sitter provider implements CodeParserProvider', () => {
  const provider = createTreeSitterCodeParserProvider();
  expectTypeOf(provider).toMatchTypeOf<CodeParserProvider>();
  expectTypeOf(provider).toMatchTypeOf<Provider<'code-parser'>>();
});
