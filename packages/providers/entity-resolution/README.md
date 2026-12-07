# `@knowledge-graph/provider-entity-resolution`

Provider `entity-resolution` para fusionar menciones equivalentes sin depender de embeddings ni LLM.

## Contrato

- `EntityResolutionProvider`: genera pares candidatos con agrupación previa (blocking), puntúa cada par y decide `merge`, `review` o `separate`.
- Coincidencia exacta sobre `normalizeCanonicalKey` del paquete `@knowledge-graph/graph-model`.
- Alias declarados por el usuario (diccionario) fusionan de forma determinista.
- Similitud difusa combinando Jaro-Winkler y Jaccard sobre n-gramas de caracteres (sin BM25).
- Umbrales configurables por tipo de entidad; zona intermedia de revisión.
- Restricciones: tipos distintos nunca fusionan; pares en `neverMergePairs`; siglas cortas y prefijos no fusionan solo por difusa.

## Uso

```ts
import { createEntityResolutionProvider } from '@knowledge-graph/provider-entity-resolution';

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
