import type { Provider } from '@caeher/knowledge-graph-contracts';
import { expectTypeOf, test } from 'vitest';

import type { KeywordProvider } from '../src/index.js';
import { TfidfCorpus } from '../src/tfidf-corpus.js';

test('KeywordProvider extiende Provider de keyword', () => {
  const provider = {
    name: 'demo-keywords',
    version: '1.0.0',
    kind: 'keyword',
    execution: 'local',
    capabilities: ['tf-idf', 'yake', 'incremental-corpus'],
    corpus: new TfidfCorpus(),
    extract: async () => ({
      documentId: 'x',
      language: 'en',
      method: 'yake',
      keywords: [],
    }),
    registerDocument: () => undefined,
    unregisterDocument: () => true,
  } satisfies KeywordProvider;

  expectTypeOf(provider).toMatchTypeOf<Provider<'keyword'>>();
});
