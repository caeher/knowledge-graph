# @knowledge-graph/provider-chunking

Provider `chunking` para normalizar texto fuente, conservar el mapa de posiciones hacia
el original y dividir documentos parseados en chunks estables.

## Uso

```ts
import { parseMarkdownDocument } from '@knowledge-graph/provider-parser-markdown';
import {
  createChunkingProvider,
  createChunkStage,
  createNormalizeStage,
} from '@knowledge-graph/provider-chunking';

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
- `createChunkStage()` — segmentación fija con solapamiento o recursiva
  (sección → bloque → párrafo → oración → palabra → grafo).

## Contador de tokens

Inyecte un `TokenCounter` en `createChunkingProvider` o `chunkDocument`. Por defecto se
usa una aproximación de ~4 caracteres UTF-16 por token.

## Identificadores

Cada `DocumentChunk.id` proviene de `deriveChunkId` (`documentId`, texto exacto del
original y `occurrence`), alineado con `@knowledge-graph/graph-model`.
