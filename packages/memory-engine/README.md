# @caeher/knowledge-graph-memory-engine

Motor en memoria de grafo, vectores y caché, sin dependencias externas.

`core` lo usa como valor predeterminado de `createKnowledgeGraph()` y
`@caeher/knowledge-graph-storage-memory` lo publica como provider. Compartirlo evita mantener
dos implementaciones y que `core` importe `packages/storage/*` (ver ADR 0001).
