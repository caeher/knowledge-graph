# @knowledge-graph/storage-memory

Implementación de referencia en memoria de `GraphStorageProvider`, `VectorStorageProvider`
y `CacheProvider`. Pensada para desarrollo local, pruebas y entornos sin servicios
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

### Caché

- Política LRU con límites por número de entradas y tamaño aproximado.
- TTL por entrada, invalidación por etiquetas y aislamiento por espacio de trabajo.
- Capacidades declaradas: `ttl` y `namespaces`.
- La deduplicación de peticiones concurrentes se usa vía `cacheGetOrCompute` del contrato.

## Uso

```ts
import {
  createInMemoryCache,
  createInMemoryGraphStorage,
  createInMemoryVectorStorage,
} from '@knowledge-graph/storage-memory';

const graph = createInMemoryGraphStorage();
const vectors = createInMemoryVectorStorage();
const cache = createInMemoryCache();
```

## Conformidad

Las pruebas del paquete ejecutan `defineGraphStorageConformanceSuite`,
`defineVectorStorageConformanceSuite` y `defineCacheConformanceSuite` de
`@knowledge-graph/testing`. No formar parte del
grafo núcleo (ADR 0001): `core` y `contracts` no deben importar este paquete.
