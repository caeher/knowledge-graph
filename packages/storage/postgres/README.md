# @caeher/knowledge-graph-storage-postgres

Persistencia compartida de grafos en PostgreSQL. Implementa `GraphStorageProvider`
de `@caeher/knowledge-graph-contracts`. No incluye búsqueda vectorial: eso es
`storage-pgvector` (issue #65).

## Características

- Esquema `jsonb` con migraciones versionadas, nombre de esquema configurable e
  índices de tipo, adyacencia y GIN sobre propiedades.
- Pool propio (`connectionString` / `poolConfig`) o un `pg.Pool` recibido; el
  pool externo no se cierra en `dispose()`.
- Upsert por lotes en transacción. Sustituye la procedencia para permitir retirar
  evidencia obsoleta al actualizar documentos, igual que los demás almacenamientos.
  Para escrituras acumulativas independientes, `mergeProvenanceOnUpsert: true`
  fusiona procedencia en SQL sin duplicar la clave `(workspace, id)`.
- Recorridos con `WITH RECURSIVE` parametrizado y búsqueda textual nativa
  (`tsvector` + `plainto_tsquery`).
- Filtros portables compilados a SQL con placeholders `$n`: ni valores ni
  rutas de propiedades se concatenan en el texto SQL.
- Migraciones concurrentes serializadas con `pg_advisory_xact_lock`.

## Uso

```ts
import { createPostgresGraphStorage } from '@caeher/knowledge-graph-storage-postgres';

const graph = createPostgresGraphStorage({
  connectionString: process.env.DATABASE_URL,
  schema: 'knowledge_graph',
});
await graph.upsertNodes(nodes, ctx);
await graph.dispose?.();
```

Para reutilizar un pool de la aplicación:

```ts
const graph = createPostgresGraphStorage({ pool, schema: 'knowledge_graph' });
```

Los espacios de trabajo (`ctx.workspace.root`) se aíslan con una columna
`workspace`.

## Pruebas

Las pruebas de integración levantan PostgreSQL 16 con Testcontainers. Si Docker
no está disponible, esas suites se omiten (documentado en el resultado de
Vitest). Se puede apuntar a una instancia existente con `POSTGRES_URL`.

Las pruebas del paquete ejecutan `defineGraphStorageConformanceSuite` y cubren
escrituras concurrentes, migraciones paralelas, el pool externo y la ausencia
de concatenación SQL. No forma parte del grafo núcleo (ADR 0001): `core` y
`contracts` no deben importar este paquete.
