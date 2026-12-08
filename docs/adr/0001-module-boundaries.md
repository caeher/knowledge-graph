# ADR 0001: Límites de módulos y grafo de dependencias

- **Estado:** aceptado
- **Fecha:** 2026-12-06

## Contexto

El monorepo agrupa varios paquetes núcleo (`graph-model`, `contracts`, `event-system`,
`pipeline`, `query-engine`, `memory-engine`, `core`, `plugin-system`, `interaction-controller`) y categorías de extensiones
(`providers`, `storage`, `layouts`, `adapters`, `integrations`). Sin límites explícitos,
el núcleo acabaría importando implementaciones concretas (por ejemplo un driver de
OpenAI o un backend de almacenamiento), lo que impediría sustituirlas, probar el núcleo
en aislamiento y publicar contratos estables.

Ya existe la regla de ESLint `architecture/core-boundaries`, que bloquea imports de
`providers`, `storage` y `adapters` desde los paquetes núcleo. Hace
falta documentar la responsabilidad de cada módulo núcleo y el **grafo acíclico** de
dependencias permitidas entre ellos, alineado con esa regla.

## Decisión

### Responsabilidades

| Paquete                    | Nombre npm (previsto)                            | Responsabilidad                                                                                                                                                                                                                                              |
| -------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **graph-model**            | `@caeher/knowledge-graph-graph-model`            | Tipos y reglas del grafo: nodos, relaciones, registros de tipos, procedencia en el modelo, snapshots inmutables del dominio. Sin I/O, sin providers ni orquestación.                                                                                         |
| **contracts**              | `@caeher/knowledge-graph-contracts`              | Contratos de providers, errores estandarizados, validación de configuración y mapa extensible de categorías/capacidades. Solo tipos y comportamiento mínimo compartido; sin implementaciones de drivers.                                                     |
| **event-system**           | `@caeher/knowledge-graph-event-system`           | Bus de eventos tipado, suscripción y emisión entre etapas del pipeline y el ciclo de vida del grafo.                                                                                                                                                         |
| **pipeline**               | `@caeher/knowledge-graph-pipeline`               | Motor de etapas con dependencias entre etapas, paralelismo, fallos parciales y reutilización de resultados por etapa. Invoca providers **solo a través de interfaces** definidas en `contracts`, recibidas por inyección.                                    |
| **query-engine**           | `@caeher/knowledge-graph-query-engine`           | API de consultas (vecindarios, rutas, subgrafos, métricas expuestas en la API fluida) sobre el modelo en memoria o vistas proporcionadas por storage vía contratos.                                                                                          |
| **memory-engine**          | `@caeher/knowledge-graph-memory-engine`          | Estado del grafo en memoria e índices de vecinos, compartidos por `core` (grafo manual) y `storage-memory`. Sin I/O ni providers.                                                                                                                            |
| **core**                   | `@caeher/knowledge-graph-core`                   | Punto de entrada público (`createKnowledgeGraph`, builder, snapshots import/export, logging estructurado), composición e inyección de dependencias. Registra y resuelve providers por nombre sin importar paquetes `provider-*`, `storage-*` ni `adapter-*`. |
| **plugin-system**          | `@caeher/knowledge-graph-plugin-system`          | Carga y retirada de plugins externos: versiones, dependencias, conflictos y extensiones de consulta tipadas. Se apoya en los puntos de extensión de `core`, que no lo conoce.                                                                                |
| **interaction-controller** | `@caeher/knowledge-graph-interaction-controller` | Estado de interacción (selección, filtros, expansión de comunidades, subgrafos visibles) independiente del framework de UI; consume el modelo y las operaciones de consulta, no adapters de renderizado.                                                     |

### Dependencias permitidas (grafo dirigido acíclico)

Solo se permiten las siguientes dependencias **internas** entre paquetes núcleo
(`A → B` = `A` puede depender de `B`):

- `contracts` → `graph-model`
- `event-system` → `contracts`
- `query-engine` → `graph-model`, `contracts`
- `memory-engine` → `graph-model`, `contracts`
- `pipeline` → `graph-model`, `contracts`, `event-system`
- `core` → `graph-model`, `contracts`, `event-system`, `pipeline`, `query-engine`, `memory-engine`
- `plugin-system` → `graph-model`, `contracts`, `event-system`, `query-engine`, `pipeline`, `core`
- `interaction-controller` → `graph-model`, `query-engine`

Ningún paquete núcleo depende de otro que, directa o indirectamente, dependa de él.
El diagrama y la comprobación topológica viven en [README.md](./README.md).

### Frontera con implementaciones

- **`core` y `contracts`** no importan ni reexportan `packages/providers/*`,
  `packages/storage/*` ni `packages/adapters/*`. Esto coincide con
  `architecture/core-boundaries` en `tooling/eslint-boundaries.mjs`.
- **`graph-model`**, **`event-system`**, **`pipeline`**, **`query-engine`**,
  **`memory-engine`** e **`interaction-controller`** tampoco las importan; trabajan con
  tipos de `contracts` y datos de `graph-model`.
- La misma regla comprueba las dependencias permitidas entre paquetes núcleo. Las pruebas
  (`tests/`) quedan exentas, para poder usar implementaciones reales.
- Las **apps**, **examples** e **integraciones** ensamblan implementaciones concretas
  y las pasan al `core` en tiempo de configuración o arranque.

## Alternativas descartadas

1. **Un solo paquete `core` monolítico** con todo el modelo y los contratos mezclados.
   Descartado: dificulta pruebas unitarias del modelo, fuerza a los autores de providers
   a depender del orquestador completo y encarece los ciclos de compilación.

2. **Permitir que `core` importe providers por conveniencia** (por ejemplo reexportar el
   driver por defecto). Descartado: acopla el núcleo a una implementación, rompe el
   objetivo de sustitución tipo Laravel y contradice la regla de lint ya activa.

3. **Grafo con `contracts` dependiendo de `pipeline` o `core`** para “tipar” eventos de
   etapas. Descartado: introduciría ciclo (`core` → `pipeline` → `contracts` → `core`).

4. **`interaction-controller` dentro de `adapters`**. Descartado: el estado de interacción
   debe reutilizarse entre React, Vue, Svelte, etc.; los adapters solo traducen a librerías
   gráficas (Sigma, Cytoscape, etc.).

## Consecuencias

- Cada nuevo paquete núcleo debe añadirse al grafo en este ADR y en `docs/adr/README.md`
  antes de crearse en `packages/`.
- Los autores de providers pueden limitarse a `@caeher/knowledge-graph-contracts` (y tipos de
  `graph-model` expuestos en los contratos) sin depender de `core`.
- Cambios en `graph-model` propagan hacia arriba; conviene mantener su superficie pequeña
  y estable.
- La regla ESLint existente debe mantenerse alineada con este documento; si se amplía la
  protección a más paquetes, actualizar este ADR y el README raíz en el mismo cambio.
