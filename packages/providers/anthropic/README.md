# @caeher/knowledge-graph-provider-anthropic

Provider `LlmProvider` para la API de mensajes de [Anthropic](https://docs.anthropic.com/).

## Uso

```ts
import { createSecretRef } from '@caeher/knowledge-graph-contracts';
import { createAnthropicLlmProvider } from '@caeher/knowledge-graph-provider-anthropic';

const llm = createAnthropicLlmProvider({
  apiKey: createSecretRef(
    'anthropic',
    () => process.env.ANTHROPIC_API_KEY ?? '',
  ),
  baseUrl: process.env.ANTHROPIC_BASE_URL ?? 'https://api.anthropic.com',
  defaultModel: process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-4-20250514',
});
```

El modelo siempre es configurable por entrada (`input.model`) o por `defaultModel`.
Las capacidades declaradas (`streaming`, `structured_output`) se infieren del modelo
por defecto; puede sobreescribirlas con `capabilities` si lo necesita.

## Pruebas

Las pruebas de CI usan un servidor HTTP local. Para una verificación manual contra la API real:

```powershell
$env:KG_ANTHROPIC_LLM_LIVE = '1'
$env:ANTHROPIC_API_KEY = '<tu-clave>'
pnpm --filter @caeher/knowledge-graph-provider-anthropic test
```
