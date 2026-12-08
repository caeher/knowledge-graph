# @caeher/knowledge-graph-provider-retrieval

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

Registrado en `createKnowledgeGraph({ providers: { retrieval } })`, se usa con
`graph.retrieve(pregunta, { tokenBudget, metadata })`. Sin una instancia de `core`,
`createGraphRag` ofrece lo mismo sobre almacenamientos sueltos.

El presupuesto cubre chunks, entidades y relaciones. La evidencia son las citas de
lo devuelto.

## Control de acceso

`metadata` se exige a cada nodo y relación. Un elemento que no declara esos campos
hereda los de los documentos de los que procede, así que basta con anotar el nodo
del documento:

```ts
await graph.nodes.update(documentId, { metadata: { tenant: 'acme' } });
await graph.retrieve('¿Quién fundó la empresa?', {
  metadata: { tenant: 'acme' },
});
```

Cada fragmento lleva documento y rango de caracteres. La fusión no compara
puntuaciones de escalas distintas (BM25 frente a coseno): solo rangos.

## Ejemplo local

```ts
import { runLocalGraphRagExample } from '@caeher/knowledge-graph-provider-retrieval';

const context = await runLocalGraphRagExample(
  'Como cita GraphRAG las fuentes?',
);
// context.chunks, context.entities, context.relations, context.evidence
```

Usa almacenamiento en memoria y embeddings deterministas, sin red.
