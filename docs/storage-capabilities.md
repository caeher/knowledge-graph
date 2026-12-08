# Capacidades de los almacenamientos

<!-- Generado con `pnpm --filter @caeher/knowledge-graph-compat capabilities`. No editar. -->

Tabla obtenida de lo que declara cada provider con sus opciones por defecto. SQLite se
muestra en memoria; con un archivo también es `durable`.

## Grafo

|  | memory | sqlite | postgres | neo4j |
| --- | :-: | :-: | :-: | :-: |
| `cascade-delete` | sí | sí | sí | sí |
| `durable` | — | — | sí | sí |
| `full-text-search` | sí | sí | sí | sí |
| `native-traversal` | sí | sí | sí | sí |
| `strong-consistency` | sí | sí | sí | sí |
| `transactions` | sí | sí | sí | sí |

## Vectores

|  | memory | pgvector | qdrant | chroma |
| --- | :-: | :-: | :-: | :-: |
| `approximate-search` | — | sí | sí | sí |
| `exact-search` | sí | — | — | — |
| `post-filter` | — | sí | — | — |
| `pre-filter` | sí | — | sí | sí |
| `strong-consistency` | sí | sí | sí | sí |

## Métricas vectoriales

|  | memory | pgvector | qdrant | chroma |
| --- | :-: | :-: | :-: | :-: |
| `cosine` | sí | sí | sí | sí |
| `dot` | sí | sí | sí | sí |
| `euclidean` | sí | sí | sí | sí |

## Operadores de filtro vectorial

|  | memory | pgvector | qdrant | chroma |
| --- | :-: | :-: | :-: | :-: |
| `eq` | sí | sí | sí | sí |
| `exists` | sí | sí | sí | — |
| `gt` | sí | sí | sí | sí |
| `gte` | sí | sí | sí | sí |
| `in` | sí | sí | sí | sí |
| `lt` | sí | sí | sí | sí |
| `lte` | sí | sí | sí | sí |
| `ne` | sí | sí | sí | sí |

## Caché

|  | memory | redis |
| --- | :-: | :-: |
| `namespaces` | sí | sí |
| `ttl` | sí | sí |
