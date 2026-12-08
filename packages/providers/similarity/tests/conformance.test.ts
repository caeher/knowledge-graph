import { testProvider } from '@caeher/knowledge-graph-testing/vitest';

import {
  createBm25SimilarityProvider,
  createCosineSimilarityProvider,
  createJaccardSimilarityProvider,
} from '../src/index.js';

const TEXTS = [
  'el faro del puerto',
  'un faro en el puerto',
  'pan con harina',
] as const;

testProvider('similarity', () => createCosineSimilarityProvider(), {
  name: 'coseno',
  values: [
    [1, 0, 0.1],
    [0.9, 0.1, 0],
    [0, 1, 0],
  ],
});
testProvider('similarity', () => createJaccardSimilarityProvider(), {
  name: 'Jaccard',
  values: TEXTS,
});
testProvider(
  'similarity',
  () => {
    const provider = createBm25SimilarityProvider();
    for (const text of TEXTS) {
      provider.addDocument(text, text);
    }
    return provider;
  },
  { name: 'BM25', values: TEXTS },
);
