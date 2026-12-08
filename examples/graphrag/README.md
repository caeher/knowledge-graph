# GraphRAG

Recupera el contexto para responder una pregunta: fragmentos con su cita, entidades y relaciones,
dentro de un presupuesto de tokens. La librería prepara el contexto; la respuesta la escribe el
modelo que elijas.

Los embeddings son los de prueba, que no necesitan red y solo reconocen textos idénticos. Para
buscar por significado, cambia `embedding` por un provider real, por ejemplo el de Ollama.

```sh
pnpm turbo run build --filter=@caeher/knowledge-graph-example-graphrag
pnpm --filter @caeher/knowledge-graph-example-graphrag start
```
