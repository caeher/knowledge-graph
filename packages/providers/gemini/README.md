# @knowledge-graph/provider-gemini

Provider `LlmProvider` para la API [Gemini](https://ai.google.dev/gemini-api/docs) de Google.

## Uso

```ts
import { createSecretRef } from '@knowledge-graph/contracts';
import { createGeminiLlmProvider } from '@knowledge-graph/provider-gemini';

const llm = createGeminiLlmProvider({
  apiKey: createSecretRef('gemini', () => process.env.GEMINI_API_KEY ?? ''),
  baseUrl:
    process.env.GEMINI_BASE_URL ?? 'https://generativelanguage.googleapis.com',
  defaultModel: process.env.GEMINI_MODEL ?? 'gemini-2.0-flash',
});
```

El modelo se define en la URL de la API (`defaultModel` o `input.model`).
Las capacidades declaradas se infieren del modelo por defecto.

## Pruebas

Las pruebas de CI usan un servidor HTTP local. Para una verificación manual:

```powershell
$env:KG_GEMINI_LLM_LIVE = '1'
$env:GEMINI_API_KEY = '<tu-clave>'
pnpm --filter @knowledge-graph/provider-gemini test
```
