# `@caeher/knowledge-graph-provider-entity-resolution`

Provider `entity-resolution` para fusionar menciones equivalentes con coincidencia
exacta, difusa y —de forma opcional— semántica con contexto.

## Contrato

- `EntityResolutionProvider`: genera pares candidatos con agrupación previa (blocking), puntúa cada par y decide `merge`, `review` o `separate`.
- Coincidencia exacta sobre `normalizeCanonicalKey` del paquete `@caeher/knowledge-graph-graph-model`.
- Alias declarados por el usuario (diccionario) fusionan de forma determinista.
- Similitud difusa combinando Jaro-Winkler y Jaccard sobre n-gramas de caracteres (sin BM25).
- Umbrales configurables por tipo de entidad; zona intermedia de revisión.
- Restricciones: tipos distintos nunca fusionan; pares en `neverMergePairs`; siglas cortas, prefijos y números distintos (`Python 2`/`Python 3`) no fusionan solo por difusa. Los pares excluidos se respetan también de forma transitiva y prevalecen sobre el diccionario.
- Resolución semántica (`createSemanticEntityResolutionProvider`): vecinos vía `VectorStorageProvider`, representación nombre+tipo+contexto, combinación ponderada de señales y verificación LLM opcional para casos dudosos.

## Resolución semántica

```ts
import { createDeterministicEmbeddingProvider } from '@caeher/knowledge-graph-contracts';
import { createInMemoryVectorStorage } from '@caeher/knowledge-graph-storage-memory';
import { createSemanticEntityResolutionProvider } from '@caeher/knowledge-graph-provider-entity-resolution';

const resolver = createSemanticEntityResolutionProvider({
  embedding: createDeterministicEmbeddingProvider({
    space: { model: 'local', dimensions: 32, normalization: 'unit' },
  }),
  vectorStorage: createInMemoryVectorStorage(),
});

await resolver.resolveMentions(
  [
    {
      mentionId: 'm1',
      surface: 'Mercurio',
      type: 'concept',
      context: 'El planeta Mercurio orbita cerca del Sol.',
    },
  ],
  ctx, // ProcessingContext
);
```

- Cada cluster indica sus `mentionIds`. `pendingReview` contiene como máximo un par por cada dos clusters.
- El mismo nombre con contextos incompatibles no se fusiona, tampoco a través de otra mención.
- Nombres que no se parecen nunca se fusionan solo por sus vectores: si son muy similares pasan a revisión, donde puede decidir el LLM (`llmVerification`) o una persona.
- Los vectores de las menciones son temporales y usan una colección propia.
- **Calibración:** `semanticGuards` depende del modelo de embeddings. Los valores predeterminados son un punto de partida; el conjunto de evaluación de CI usa vectores simulados y comprueba la combinación de señales, no un modelo real. Mide el tuyo con `measureEntityResolutionEvaluation`.

## Uso

```ts
import { createEntityResolutionProvider } from '@caeher/knowledge-graph-provider-entity-resolution';

const resolver = createEntityResolutionProvider({
  dictionary: [
    {
      canonical: 'JavaScript',
      type: 'technology',
      aliases: ['JavaScript', 'Javascript', 'JS', 'ECMAScript'],
    },
  ],
});

const result = resolver.resolve([
  { surface: 'Javascript', type: 'technology' },
  { surface: 'JS', type: 'technology' },
]);
```

El resultado agrupa superficies equivalentes bajo una forma canónica estable, independiente del orden de entrada.
