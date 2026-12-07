# @knowledge-graph/storage-memory

Implementación de referencia en memoria de `GraphStorageProvider`. Pensada para
desarrollo local, pruebas y entornos sin servicios externos; funciona en Node.js y en
navegador.

## Características

- Índices por identificador de nodo, tipo de nodo y adyacencia (entrada, salida y no dirigida).
- Transacciones con instantánea del espacio de trabajo y `rollback` que restaura el estado.
- Copias defensivas en todas las lecturas de nodos, aristas, metadatos y comunidades.

## Uso

```ts
import { createInMemoryGraphStorage } from '@knowledge-graph/storage-memory';

const storage = createInMemoryGraphStorage();
```

## Conformidad

Las pruebas del paquete ejecutan `defineGraphStorageConformanceSuite` de
`@knowledge-graph/testing`. No formar parte del grafo núcleo (ADR 0001): `core` y
`contracts` no deben importar este paquete.
