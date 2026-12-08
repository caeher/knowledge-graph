# @caeher/knowledge-graph-provider-similarity

Providers y utilidades de similitud reutilizables: coseno sobre vectores, Jaccard sobre
tokens o n-gramas y BM25 sobre texto con índice incremental.

## Uso

```ts
import {
  createBm25SimilarityProvider,
  createCosineSimilarityProvider,
  createJaccardSimilarityProvider,
} from '@caeher/knowledge-graph-provider-similarity';

const cosine = createCosineSimilarityProvider();
cosine.compare([1, 0], [0.6, 0.8]);

const jaccard = createJaccardSimilarityProvider({
  mode: 'ngrams',
  ngramSize: 2,
});
jaccard.compare('graph database nodes', 'database nodes edges');

const bm25 = createBm25SimilarityProvider();
bm25.addDocument('doc-a', 'graph databases store nodes and edges');
bm25.scoreIndexedDocument('graph nodes', 'doc-a');
```

Cada implementación expone {@link SimilarityProvider}: `compare` para pares, `scoreCandidates`
para lotes y `scoreRange` con el rango declarado del puntaje (mayor = más similar).
