# @caeher/knowledge-graph-query-engine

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
`minConfidence`, `minWeight`, `search`, `semantic`, `path`, `community`, `evidence`,
`verified`, `metric`, `project`, `aggregate`, `orderBy`, `limit`, `after`, más
`execute`, `stream`, `count`, `first`, `asSubgraph` y `explain`.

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

## Búsqueda textual

`.search(texto, { fields, mode, locale })` encuentra nodos por etiqueta, alias o
contenido. Usa un índice BM25 propio (con altas, cambios y bajas) cuando el
almacenamiento no ofrece búsqueda textual. Normaliza acentos y mayúsculas
(`analisis` encuentra `análisis`), admite prefijos y tolerancia a errores, y
devuelve fragmentos con la posición de cada coincidencia. Se combina con
`nodes`, `where` y `neighbors`.

## Búsqueda semántica

`.semantic(texto | vector, { topK, minScore, groupBy, filter })` consulta el
`VectorStorageProvider` de la colección del espacio de embeddings activo. Los
filtros se trasladan al motor cuando declara `pre-filter` y los operadores; si
no, se aplican después ampliando candidatos. Un vector de dimensión distinta se
rechaza antes de consultar. `explain()` indica qué filtros se empujaron. Si no
se alcanzan `topK` coincidencias existentes, el resultado marca `partial`.

## Rutas, comunidades, métricas y subgrafos

- `.path({ from, to, maxLength, relationshipTypes })` restringe a la ruta más corta.
- `.community(id)` limita a los miembros de una comunidad.
- `.orderBy({ field: { metric: 'pagerank' } })` y `.metric({ metric, min, max })`
  usan anotaciones precalculadas o un `AnalyticsProvider` inyectado. Si la
  métrica no está calculada, el error lo dice con claridad.
- `.verified()` y `.evidence({ origin, provider, documentId })` piden solo lo
  explícito o verificado, excluyendo lo inferido.
- `.project([...])` y `.aggregate({ count, by })` proyectan campos y cuentan.
- `.asSubgraph()` devuelve un `GraphSnapshot` parcial. La definición sigue
  siendo serializable y los resultados, paginables.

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
pnpm --filter @caeher/knowledge-graph-query-engine test
```
