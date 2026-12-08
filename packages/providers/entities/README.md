# @caeher/knowledge-graph-provider-entities

Provider `entity` para extraer menciones con evidencia localizable: diccionario con alias,
reglas configurables y LLM acotado al esquema de tipos.

## Uso

```ts
import { createEntityProvider } from '@caeher/knowledge-graph-provider-entities';

const entities = createEntityProvider({
  dictionary: {
    entries: [
      {
        canonical: 'C',
        type: 'technology',
        terms: ['C'],
      },
      {
        canonical: 'C++',
        type: 'technology',
        terms: ['C++'],
      },
    ],
  },
  rules: {
    rules: [
      {
        id: 'email',
        type: 'person',
        pattern: String.raw`\b[\w.%+-]+@[\w.-]+\.[A-Za-z]{2,}\b`,
      },
    ],
  },
});

const result = await entities.extract(
  {
    documentId: 'doc-1',
    chunkId: 'chunk-0',
    text: 'Contact: ada@example.com uses C++.',
    chunkRange: { start: 0, end: 32 },
  },
  ctx,
);
```

## Extracción LLM

`createLlmEntityProvider` usa {@link invokeStructuredLlm} de `@caeher/knowledge-graph-core` con
{@link createRecordedLlmProvider} o cualquier {@link LlmProvider}. Las citas deben existir
en el texto del chunk; de lo contrario la invocación se repara o descarta la salida.

## Composición

`createCompositeEntityProvider` ejecuta varios extractores y resuelve menciones solapadas
por confianza, longitud y prioridad (`dictionary` > `rules` > `llm`).
