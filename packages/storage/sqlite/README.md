# @caeher/knowledge-graph-storage-sqlite

Persistencia local de grafos en un archivo SQLite, sin servidor. Pensada para
aplicaciones de escritorio y herramientas de línea de comandos. Implementa
`GraphStorageProvider` de `@caeher/knowledge-graph-contracts`.

## Características

- Esquema con migraciones versionadas e índices de tipo y adyacencia
  (`workspace+type`, `source`, `target`).
- Búsqueda textual con FTS5 (`unicode61`) y transacción `BEGIN IMMEDIATE`.
- Recorridos con `WITH RECURSIVE` parametrizado y expansión por índices.
- Filtros portables (`GraphStorageFilter`) compilados a SQL con placeholders:
  ni valores ni rutas de propiedades se concatenan en el texto SQL.
- Modo WAL en archivos, `busy_timeout` y una sola transacción de escritura a
  la vez.

## Uso

```ts
import { createSqliteGraphStorage } from '@caeher/knowledge-graph-storage-sqlite';

const graph = createSqliteGraphStorage({ path: './graph.db' });
await graph.upsertNodes(nodes, ctx);
await graph.dispose?.();
```

Sin `path` usa una base `:memory:` (útil en pruebas). Los espacios de trabajo
(`ctx.workspace.root`) se aíslan con una columna `workspace`.

## Conformidad

Las pruebas del paquete ejecutan `defineGraphStorageConformanceSuite` y cubren
reabrir el archivo, migrar un esquema anterior y la ausencia de concatenación
SQL. No forma parte del grafo núcleo (ADR 0001): `core` y `contracts` no deben
importar este paquete.
