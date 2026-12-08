# ADR 0003: Persistencia — grafo, vectorial y caché

- **Estado:** aceptado
- **Fecha:** 2026-12-06

## Contexto

Un grafo de conocimiento operativo necesita persistir la estructura del grafo, embeddings
para búsqueda semántica y, con frecuencia, una capa de caché para resultados de etapas,
consultas o metadatos. Esas tres preocupaciones suelen implementarse con tecnologías
distintas (grafo relacional/documento, base vectorial, Redis/memoria) que **no comparten
una misma transacción distribuida** en la mayoría de despliegues.

Sin una decisión explícita, el código podría asumir atomicidad entre grafo y vectores y
dejar el sistema inconsistente ante fallos parciales.

## Decisión

1. **Tres contratos separados** en `@caeher/knowledge-graph-contracts` (implementados en
   `packages/storage/*` y categorías afines):
   - **Graph storage**: nodos, relaciones, procedencia persistida, índices estructurales.
   - **Vector storage**: colecciones de embeddings, metadatos de punto, búsqueda por
     similitud; agnóstico del motor (pgvector, Qdrant, memoria, etc.).
   - **Cache**: pares clave-valor con TTL opcional, invalidación y serialización de
     artefactos de pipeline o consultas.

2. **Sin transacción cruzada obligatoria**: el núcleo **no** garantiza commit atómico entre
   grafo, vectores y caché salvo que un único provider documente explícitamente soporte
   multi-dominio (caso excepcional, no asumido por defecto).

3. **Orden y compensación**: operaciones que tocan más de un backend siguen un orden
   documentado (por ejemplo persistir grafo → indexar vectores → invalidar caché) y dejan
   constancia en eventos/logs ante fallo parcial; las etapas de pipeline pueden reintentar
   o marcar el grafo como “pendiente de indexación”.

4. **Lecturas**: las consultas que combinan grafo y vectores (híbridas) leen de cada
   provider por separado y fusionan en `query-engine` o capa de búsqueda; la consistencia
   eventual entre índices es aceptable si se documenta el retardo máximo esperado en la
   configuración del despliegue.

5. **Caché opcional**: la ausencia de `CacheProvider` debe degradar a recomputo, no a error,
   salvo que la configuración exija caché para límites de coste.

## Alternativas descartadas

1. **Un solo `StorageProvider` con todos los métodos**. Descartado: fuerza implementaciones
   monolíticas y obliga a dependencias innecesarias en despliegues solo-grafo.

2. **Transacciones de dos fases entre grafo y vector por defecto**. Descartado: pocos
   motores lo soportan; añade complejidad y latencia sin beneficio en la mayoría de casos.

3. **Embeddings solo dentro del grafo sin contrato vectorial**. Descartado: impide optimizar
   índices ANN y cambiar de motor vectorial sin migrar el grafo.

4. **Sincronización síncrona bloqueante grafo→vector en cada escritura de nodo**. Descartado
   para el camino caliente; se preferirá indexación asíncrona por etapa de pipeline con
   señales de progreso.

## Consecuencias

- Los issues de `storage-*` implementan un contrato cada uno; las suites de conformidad son
  independientes por dominio.
- La API pública debe exponer estados de “indexación pendiente” o eventos equivalentes para
  que las apps muestren consistencia eventual.
- Tests de integración multi-backend documentan escenarios de fallo (grafo guardado, vector
  no indexado) y la recuperación esperada.
- `core` y `contracts` no importan implementaciones concretas; solo tipos de contrato
  ([ADR 0001](./0001-module-boundaries.md)).
