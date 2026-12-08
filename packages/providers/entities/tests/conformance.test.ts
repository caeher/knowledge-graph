import { createMockLlmProvider } from '@caeher/knowledge-graph-testing';
import { testProvider } from '@caeher/knowledge-graph-testing/vitest';

import {
  createCompositeEntityProvider,
  createDictionaryEntityProvider,
  createLlmEntityProvider,
  createRulesEntityProvider,
} from '../src/index.js';

const text = 'Ada Lovelace trabajó en Acme Corp.';
const dictionary = () =>
  createDictionaryEntityProvider({
    entries: [
      { canonical: 'Ada Lovelace', type: 'person', terms: ['Ada Lovelace'] },
    ],
  });
const rules = () =>
  createRulesEntityProvider({
    rules: [
      {
        id: 'org',
        type: 'organization',
        pattern: String.raw`\bAcme Corp\b`,
        confidence: 0.9,
      },
    ],
  });

testProvider('entity', dictionary, { name: 'diccionario', text });
testProvider('entity', rules, { name: 'reglas', text });
testProvider(
  'entity',
  () => createCompositeEntityProvider({ providers: [dictionary(), rules()] }),
  { name: 'compuesto', text },
);
testProvider(
  'entity',
  () =>
    createLlmEntityProvider({
      llm: createMockLlmProvider({
        structured: () => ({
          entities: [
            { name: 'Ada Lovelace', type: 'person', quote: 'Ada Lovelace' },
          ],
        }),
      }),
    }),
  { name: 'modelo de lenguaje', text },
);
