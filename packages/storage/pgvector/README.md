# @caeher/knowledge-graph-storage-pgvector

Almacenamiento vectorial en PostgreSQL con la extensión
[pgvector](https://github.com/pgvector/pgvector). Implementa
`VectorStorageProvider` y funciona sin `storage-postgres`, aunque puede compartir
su pool y su base de datos.

```ts
import { createPgVectorStorage } from '@caeher/knowledge-graph-storage-pgvector';

const vectors = createPgVectorStorage({
  connectionString: process.env.DATABASE_URL,
  schema: 'knowledge_graph',
  index: { type: 'hnsw', m: 16, efConstruction: 64, efSearch: 100 },
});
```

Para usar el pool de la aplicación, que no se cierra en `dispose()`:

```ts
const graph = createPostgresGraphStorage({ pool });
const vectors = createPgVectorStorage({ pool });
```

## Colecciones e índices

Cada colección de cada espacio de trabajo tiene su tabla, con dimensión, métrica
y normalización fijas. El catálogo `vector_collections` guarda su especificación.

| `index.type` | Búsqueda   | Notas                                                                     |
| ------------ | ---------- | ------------------------------------------------------------------------- |
| `hnsw`       | Aproximada | Por defecto. Se crea con la tabla.                                        |
| `ivfflat`    | Aproximada | Se crea al alcanzar `buildAfterRows` filas; antes, la búsqueda es exacta. |
| `none`       | Exacta     | Sin límite de dimensión de índice.                                        |

`vector` admite índices de hasta 2 000 dimensiones y `halfvec`, de hasta 4 000.
`columnType: 'auto'` usa `halfvec` solo cuando hace falta; pierde precisión a
cambio de poder indexar. Por encima de 4 000 hay que usar `{ type: 'none' }`.

Un índice aproximado aplica el filtro después de elegir candidatos. Con pgvector
0.8 o posterior se usa la exploración iterativa y, si aun así faltan resultados,
la consulta se repite de forma exacta. `onShortResults: 'warn'` evita esa segunda
consulta y lo registra en el log.

## Requisitos

pgvector 0.5.0 o posterior, y 0.7.0 para `halfvec`. El provider crea la extensión
si falta y tiene permisos; `createExtension: false` lo impide. Los errores indican
cómo instalarla o actualizarla.

## Pruebas

Levantan `pgvector/pgvector:pg16` con Testcontainers y se omiten sin Docker. Con
`PGVECTOR_URL` se usa una instancia existente.
