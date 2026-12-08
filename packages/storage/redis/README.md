# @caeher/knowledge-graph-storage-redis

Caché compartida entre procesos en Redis. Implementa `CacheProvider` con
namespaces, caducidad, operaciones múltiples e invalidación por etiquetas.

```ts
import { createRedisCache } from '@caeher/knowledge-graph-storage-redis';

const cache = createRedisCache({
  url: 'redis://localhost:6379',
  prefix: 'mi-aplicacion',
  defaultTtlMs: 7 * 24 * 60 * 60 * 1000,
});
```

También acepta el cliente de la aplicación, de `redis` o de `ioredis`, que no se
cierra en `dispose()`: `createRedisCache({ client })`.

## Comportamiento

- **Redis no disponible.** Las lecturas no encuentran nada, las escrituras se
  omiten y se registra un aviso por incidente. `healthCheck()` sí informa del
  fallo. Las invalidaciones que no llegaron se aplican antes de la siguiente
  lectura de la misma instancia. Si el proceso termina antes, se pierden: con
  `defaultTtlMs` se acota cuánto puede durar una entrada obsoleta.
- **Etiquetas.** Cada una tiene un conjunto con sus claves. Invalidar solo recorre
  ese conjunto; nunca se usan `KEYS` ni `SCAN`.
- **Prefijo.** Todas las claves empiezan por `{prefijo:espacio de trabajo}`. Ese
  fragmento las sitúa en el mismo slot, como exige Redis Cluster.
- **Vectores.** Las listas numéricas se guardan en binario, con precisión simple
  solo si no pierden ningún valor.

Requiere Redis 5 o posterior.

## Pruebas

Levantan `redis:7.2-alpine` con Testcontainers y se omiten sin Docker, salvo las
que no necesitan servidor. Con `REDIS_URL` se usa uno existente.
