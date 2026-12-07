# @knowledge-graph/provider-retrieval

Recupera el contexto más útil para responder una pregunta (GraphRAG): chunks
citables, entidades, relaciones y evidencia, dentro de un presupuesto de tokens.
La librería **no** genera la respuesta final.

## Contrato

`RetrievalProvider.retrieve(request, ctx)` combina:

- búsqueda **vectorial** y **textual** del motor de consultas
- expansión por el **grafo** desde las entidades de la pregunta
- fusión híbrida por **rango recíproco** (RRF), con pesos configurables
- reordenación opcional (`RetrievalReranker`)
- filtros **obligatorios** de espacio de trabajo y metadatos, también en la
  expansión

`graph.retrieve(pregunta, { tokenBudget })` es la fachada fluida sobre ese
provider (`createGraphRag`).

Cada fragmento lleva documento y rango de caracteres. La fusión no compara
puntuaciones de escalas distintas (BM25 frente a coseno): solo rangos.

## Ejemplo local

```ts
import { runLocalGraphRagExample } from '@knowledge-graph/provider-retrieval';

const context = await runLocalGraphRagExample(
  'Como cita GraphRAG las fuentes?',
);
// context.chunks, context.entities, context.relations, context.evidence
```

Usa almacenamiento en memoria y embeddings deterministas, sin red.
