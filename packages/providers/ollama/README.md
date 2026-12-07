# @knowledge-graph/provider-ollama

Provider `LlmProvider` para [Ollama](https://ollama.com/) en local o en red
(`baseUrl` configurable).

## Uso

```ts
import { createOllamaLlmProvider } from '@knowledge-graph/provider-ollama';

const llm = createOllamaLlmProvider({
  baseUrl: process.env.OLLAMA_BASE_URL ?? 'http://127.0.0.1:11434',
  defaultModel: process.env.OLLAMA_MODEL ?? 'llama3.2',
});
```

En `initialize` y `healthCheck` se comprueba que el modelo declarado aparece en
`/api/tags` (desactivable con `verifyModelAvailability: false`).

## Pruebas

Las pruebas de CI usan un servidor HTTP local con respuestas grabadas. Para
probar contra un daemon Ollama real:

```powershell
$env:KG_OLLAMA_LLM_LIVE = '1'
$env:OLLAMA_MODEL = 'llama3.2'
pnpm --filter @knowledge-graph/provider-ollama test
```
