# @caeher/knowledge-graph-provider-ollama

Providers para [Ollama](https://ollama.com/) en local o en red: `LlmProvider` y
`EmbeddingProvider` (`/api/embed`), con `baseUrl` configurable.

## Uso

```ts
import { createOllamaLlmProvider } from '@caeher/knowledge-graph-provider-ollama';

const llm = createOllamaLlmProvider({
  baseUrl: process.env.OLLAMA_BASE_URL ?? 'http://127.0.0.1:11434',
  defaultModel: process.env.OLLAMA_MODEL ?? 'llama3.2',
});
```

En `initialize` y `healthCheck` se comprueba que el modelo declarado aparece en
`/api/tags` (desactivable con `verifyModelAvailability: false`).

## Embeddings

```ts
import { createOllamaEmbeddingProvider } from '@caeher/knowledge-graph-provider-ollama';

const embedding = createOllamaEmbeddingProvider({
  baseUrl: process.env.OLLAMA_BASE_URL ?? 'http://127.0.0.1:11434',
  defaultModel: 'nomic-embed-text',
  documentPrefix: 'passage: ',
  queryPrefix: 'query: ',
  embeddingVectorSpace: {
    model: 'nomic-embed-text',
    dimensions: 768,
    normalization: 'l2',
  },
  maxCharacters: 8_192,
  lengthPolicy: 'fail',
});
```

Use `lengthPolicy: 'truncate'` solo si acepta recortar textos largos de forma
explícita; el valor por defecto es `fail`.

## Pruebas

Las pruebas de CI usan un servidor HTTP local con respuestas grabadas. Para
probar contra un daemon Ollama real:

```powershell
$env:KG_OLLAMA_LLM_LIVE = '1'
$env:OLLAMA_MODEL = 'llama3.2'
pnpm --filter @caeher/knowledge-graph-provider-ollama test
```
