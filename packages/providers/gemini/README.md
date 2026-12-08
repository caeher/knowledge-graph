# @caeher/knowledge-graph-provider-gemini

Providers para la API [Gemini](https://ai.google.dev/gemini-api/docs) de Google:
`LlmProvider` y `EmbeddingProvider` (`batchEmbedContents`).

## Uso

```ts
import { createSecretRef } from '@caeher/knowledge-graph-contracts';
import { createGeminiLlmProvider } from '@caeher/knowledge-graph-provider-gemini';

const llm = createGeminiLlmProvider({
  apiKey: createSecretRef('gemini', () => process.env.GEMINI_API_KEY ?? ''),
  baseUrl:
    process.env.GEMINI_BASE_URL ?? 'https://generativelanguage.googleapis.com',
  defaultModel: process.env.GEMINI_MODEL ?? 'gemini-2.0-flash',
});
```

El modelo se define en la URL de la API (`defaultModel` o `input.model`).
Las capacidades declaradas se infieren del modelo por defecto.

## Embeddings

```ts
import { createSecretRef } from '@caeher/knowledge-graph-contracts';
import { createGeminiEmbeddingProvider } from '@caeher/knowledge-graph-provider-gemini';

const embedding = createGeminiEmbeddingProvider({
  apiKey: createSecretRef('gemini', () => process.env.GEMINI_API_KEY ?? ''),
  defaultModel: 'gemini-embedding-001',
  embeddingVectorSpace: {
    model: 'gemini-embedding-001',
    dimensions: 768,
    normalization: 'none',
  },
  outputDimensionality: 768,
  documentTaskType: 'RETRIEVAL_DOCUMENT',
  queryTaskType: 'RETRIEVAL_QUERY',
});
```

Los tipos de tarea (`RETRIEVAL_DOCUMENT` / `RETRIEVAL_QUERY`) distinguen documento y consulta sin prefijos de texto.

## Pruebas

Las pruebas de CI usan un servidor HTTP local. Para una verificación manual:

```powershell
$env:KG_GEMINI_LLM_LIVE = '1'
$env:GEMINI_API_KEY = '<tu-clave>'
pnpm --filter @caeher/knowledge-graph-provider-gemini test
```
