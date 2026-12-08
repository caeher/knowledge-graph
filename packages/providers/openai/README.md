# @caeher/knowledge-graph-provider-openai

Providers para APIs compatibles con OpenAI: `LlmProvider` (Chat Completions) y
`EmbeddingProvider` (endpoint `/embeddings`), con `baseURL` configurable para proxies
locales, Azure OpenAI, vLLM, etc.

## Uso

```ts
import { createSecretRef } from '@caeher/knowledge-graph-contracts';
import { createOpenAiCompatibleLlmProvider } from '@caeher/knowledge-graph-provider-openai';

const llm = createOpenAiCompatibleLlmProvider({
  apiKey: createSecretRef('openai', () => process.env.OPENAI_API_KEY ?? ''),
  baseUrl: process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1',
  defaultModel: process.env.OPENAI_MODEL ?? 'gpt-4o-mini',
});
```

El modelo siempre es configurable por entrada (`input.model`) o por
`defaultModel`; no hay claves ni modelos fijos en el código.

## Embeddings

```ts
import { createSecretRef } from '@caeher/knowledge-graph-contracts';
import { createOpenAiCompatibleEmbeddingProvider } from '@caeher/knowledge-graph-provider-openai';

const embedding = createOpenAiCompatibleEmbeddingProvider({
  apiKey: createSecretRef('openai', () => process.env.OPENAI_API_KEY ?? ''),
  baseUrl: process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1',
  defaultModel: 'text-embedding-3-small',
  embeddingVectorSpace: {
    model: 'text-embedding-3-small',
    dimensions: 512,
    normalization: 'none',
  },
  requestDimensions: 512,
  documentPrefix: '',
  queryPrefix: '',
  maxCharacters: 8_000,
  lengthPolicy: 'fail',
});
```

`lengthPolicy` controla si un texto por encima de `maxCharacters` lanza error (`fail`) o se
trunca explícitamente (`truncate`). Nunca se trunca en silencio.

## Pruebas

Las pruebas de CI usan un servidor HTTP local y respuestas grabadas. Para una
verificación manual contra la API real:

```powershell
$env:KG_OPENAI_LLM_LIVE = '1'
$env:OPENAI_API_KEY = '<tu-clave>'
pnpm --filter @caeher/knowledge-graph-provider-openai test
```
