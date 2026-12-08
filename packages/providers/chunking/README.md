# @caeher/knowledge-graph-provider-chunking

Provider `chunking` para normalizar texto fuente, conservar el mapa de posiciones hacia
el original y dividir documentos parseados en chunks estables.

## Uso

```ts
import { parseMarkdownDocument } from '@caeher/knowledge-graph-provider-parser-markdown';
import {
  createChunkingProvider,
  createChunkStage,
  createNormalizeStage,
} from '@caeher/knowledge-graph-provider-chunking';

const chunking = createChunkingProvider({
  maxTokens: 256,
  strategy: 'recursive',
});

const { document } = parseMarkdownDocument({ content: source });
const { chunks } = await chunking.chunk(
  { documentId: 'doc-1', source, parsed: document },
  ctx,
);
```

## Etapas de pipeline

- `createNormalizeStage()` — Unicode NFKC, espacios, guiones de corte e idioma con mapa
  de posiciones.
- `createChunkStage()` — segmentación fija con solapamiento, recursiva
  (sección → bloque → párrafo → oración → palabra → grafo) o semántica por
  embeddings entre ventanas de oraciones.

## Segmentación semántica

Con `strategy: 'semantic'` y un {@link EmbeddingProvider} inyectado, el texto se
divide en oraciones, se comparan ventanas contiguas con embeddings y se corta en
los puntos de menor similitud (percentil o umbral absoluto). Los tramos que
superan `maxTokens` se refinan con la segmentación recursiva existente.

```ts
import { createDeterministicEmbeddingProvider } from '@caeher/knowledge-graph-contracts';

const embedding = createDeterministicEmbeddingProvider({
  space: { model: 'demo', dimensions: 8, normalization: 'unit' },
});

const chunking = createChunkingProvider({
  strategy: 'semantic',
  embeddingProvider: embedding,
  semantic: {
    breakpoint: { mode: 'percentile', percentile: 25 },
    windowSentences: 1,
  },
});
```

## Contador de tokens

Inyecte un `TokenCounter` en `createChunkingProvider` o `chunkDocument`. Por defecto se
usa una aproximación de ~4 caracteres UTF-16 por token.

## Identificadores

Cada `DocumentChunk.id` proviene de `deriveChunkId` (`documentId`, texto exacto del
original y `occurrence`), alineado con `@caeher/knowledge-graph-graph-model`.
