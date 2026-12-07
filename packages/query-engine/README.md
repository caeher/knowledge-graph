# @knowledge-graph/query-engine

Motor de consultas de grafo: recorridos, vecindarios, rutas sin peso y extracción de
subgrafos. Opera sobre vistas definidas por contratos (`GraphStorageProvider` +
`ProcessingContext`) o snapshots en memoria, sin depender de implementaciones concretas de
storage (ADR 0001).

## Fuentes de consulta

- `createStorageGraphQuerySource({ storage, ctx })` — delega en un `GraphStorageProvider`.
- `createSnapshotGraphQuerySource({ snapshot })` — índice en memoria sobre un
  `GraphSnapshot`.

`createGraphQueryEngine(source)` expone la API de alto nivel, incluida la consulta fluida
con `engine.query()`.

## Consulta fluida básica

Constructor inmutable encadenable: `nodes`, `where`, `neighbors`, `relationships`,
`minConfidence`, `minWeight`, `orderBy`, `limit`, `after`, más `execute`, `stream`,
`count`, `first` y `explain`.

```ts
const results = await engine
  .query()
  .nodes({ type: 'concept' })
  .where({ label: 'Machine Learning' })
  .neighbors({ depth: 2 })
  .relationships(['RELATED_TO', 'MENTIONS'])
  .limit(100)
  .execute();
```

La definición serializable (`definition`) y el plan (`explain()`) indican qué fases delega
el almacenamiento y cuáles resuelve el motor en memoria.

## Recorridos

- `traverseBfs` / `traverseDfs` devuelven `AsyncGenerator` de pasos (`node` | `edge`).
- En anchura, si el almacenamiento declara `native-traversal`, se usa `traverse` nativo;
  en caso contrario (o con `maxVisitedNodes`), un recorrido genérico por lotes de vecinos.
- Opciones: `maxDepth`, `maxSteps`, `maxVisitedNodes`, `direction`, `edgeTypes`, `signal`.
- Respeta `AbortSignal` del contexto o el proporcionado en las opciones.

## Vecindarios

`neighborhood` expande por niveles llamando a `getNeighbors` **una vez por nivel** con
todos los nodos frontera (`depth`, `maxNeighborsPerNode`, `maxVisitedNodes`).

## Ruta más corta

`shortestPath` realiza BFS por niveles sin pesos entre dos nodos.

## Subgrafo

`extractSubgraph` devuelve nodos solicitados y aristas cuyos extremos pertenecen al
conjunto (relaciones internas).

## Pruebas locales

```sh
pnpm --filter @knowledge-graph/query-engine test
```
