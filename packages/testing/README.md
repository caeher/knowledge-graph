# @knowledge-graph/testing

Utilidades de prueba compartidas por implementaciones de providers. No forma parte del
grapo núcleo de ADR 0001: puede depender de `@knowledge-graph/contracts` y
`@knowledge-graph/graph-model`.

## Suite de conformidad de almacenamiento de grafo

La función `defineGraphStorageConformanceSuite` registra pruebas de Vitest reutilizables.
Cada implementación (por ejemplo `packages/storage/memory`) importa la suite en su propio
`tests/**/*.test.ts` y provee una fábrica de `GraphStorageProvider`.

Las pruebas obligatorias cubren multigrafos, aristas no dirigidas, eliminación en cascada,
upsert idempotente, paginación estable y aislamiento entre espacios de trabajo. Las pruebas
condicionales se activan solo cuando la capacidad está declarada en `provider.capabilities`;
si está declarada y el comportamiento no coincide, la suite falla.

Este paquete incluye un doble mínimo **solo en pruebas** (`tests/helpers/`) para verificar
la suite; no es el producto de `storage-memory` (issue #13).

## Suite de conformidad de almacenamiento vectorial

La función `defineVectorStorageConformanceSuite` registra pruebas de Vitest reutilizables.
Cada implementación futura de `CacheProvider` importa `defineCacheConformanceSuite` en su
propio paquete de pruebas, igual que el grafo y los vectores.

Cada implementación futura de `VectorStorageProvider` importa la suite en su propio
`tests/**/*.test.ts` y provee una fábrica del provider.

Las pruebas obligatorias cubren aislamiento entre espacios de trabajo, rechazo de dimensiones
incorrectas, conflicto al reabrir colecciones con otro espacio vectorial, orden y umbrales de
`score`, filtros portables, paginación estable y equivalencia de puntuación según la métrica.
No exigen recuperar el vector idéntico bit a bit tras normalización del motor.

Este paquete incluye un doble mínimo **solo en pruebas** para validar la suite; no sustituye
el producto de almacenamiento vectorial en memoria (issue #15).

## Suite de conformidad de modelos de lenguaje

La función `defineLlmConformanceSuite` registra pruebas de Vitest reutilizables.
Cada implementación (`packages/providers/openai`, `packages/providers/ollama`, etc.)
importa la suite en su propio `tests/**/*.test.ts` y provee una fábrica de `LlmProvider`
con respuestas grabadas o `fetch` inyectable.

Las pruebas obligatorias cubren generación, uso de tokens, modelo configurable,
streaming y salida estructurada. Las pruebas condicionales se omiten si la capacidad no
está declarada en `provider.capabilities`.
