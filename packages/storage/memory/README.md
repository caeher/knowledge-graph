# @knowledge-graph/storage-memory

Implementación de referencia en memoria de `GraphStorageProvider` y
`VectorStorageProvider`. Pensada para desarrollo local, pruebas y entornos sin servicios
externos; funciona en Node.js y en navegador.

## Características

### Grafo

- Índices por identificador de nodo, tipo de nodo y adyacencia (entrada, salida y no dirigida).
- Transacciones con instantánea del espacio de trabajo y `rollback` que restaura el estado.
- Copias defensivas en todas las lecturas de nodos, aristas, metadatos y comunidades.

### Vectores

- Vectores por colección en `Float32Array` contiguos.
- Búsqueda exacta con selección de los K mejores mediante heap.
- Métricas `cosine`, `dot` y `euclidean`; filtros portables aplicados antes del top-K.
- Capacidades declaradas: `exact-search`, `pre-filter` y `strong-consistency`.

## Uso

```ts
import {
  createInMemoryGraphStorage,
  createInMemoryVectorStorage,
} from '@knowledge-graph/storage-memory';

const graph = createInMemoryGraphStorage();
const vectors = createInMemoryVectorStorage();
```

## Conformidad

Las pruebas del paquete ejecutan `defineGraphStorageConformanceSuite` y
`defineVectorStorageConformanceSuite` de `@knowledge-graph/testing`. No formar parte del
grafo núcleo (ADR 0001): `core` y `contracts` no deben importar este paquete.
