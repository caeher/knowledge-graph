# @knowledge-graph/provider-openai

Provider `LlmProvider` para APIs compatibles con OpenAI Chat Completions (`baseURL`
configurable para proxies locales, Azure OpenAI, vLLM, etc.).

## Uso

```ts
import { createSecretRef } from '@knowledge-graph/contracts';
import { createOpenAiCompatibleLlmProvider } from '@knowledge-graph/provider-openai';

const llm = createOpenAiCompatibleLlmProvider({
  apiKey: createSecretRef('openai', () => process.env.OPENAI_API_KEY ?? ''),
  baseUrl: process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1',
  defaultModel: process.env.OPENAI_MODEL ?? 'gpt-4o-mini',
});
```

El modelo siempre es configurable por entrada (`input.model`) o por
`defaultModel`; no hay claves ni modelos fijos en el código.

## Pruebas

Las pruebas de CI usan un servidor HTTP local y respuestas grabadas. Para una
verificación manual contra la API real:

```powershell
$env:KG_OPENAI_LLM_LIVE = '1'
$env:OPENAI_API_KEY = '<tu-clave>'
pnpm --filter @knowledge-graph/provider-openai test
```
