# Cambiar de base vectorial

El mismo programa ([`src/search.ts`](./src/search.ts)) con memoria, pgvector, Qdrant y Chroma. Solo
cambia el provider que se crea en [`src/databases.ts`](./src/databases.ts).

```sh
pnpm turbo run build --filter=@caeher/knowledge-graph-example-vector-databases
pnpm --filter @caeher/knowledge-graph-example-vector-databases start memory
pnpm --filter @caeher/knowledge-graph-example-vector-databases start pgvector postgres://usuario:clave@localhost/kg
pnpm --filter @caeher/knowledge-graph-example-vector-databases start qdrant http://localhost:6333
pnpm --filter @caeher/knowledge-graph-example-vector-databases start chroma http://localhost:8000
```

Para trasladar los vectores que ya tienes sin recalcularlos, usa `copyVectors()` de
`@caeher/knowledge-graph-core`. Las pruebas necesitan Docker; sin él solo se comprueba la memoria.
