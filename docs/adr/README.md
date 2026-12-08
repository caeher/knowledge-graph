# Architecture Decision Records (ADR)

Registro de decisiones de arquitectura que condicionan los contratos públicos del monorepo
antes de implementarlos. Cada ADR sigue la misma estructura: **contexto**, **decisión**,
**alternativas descartadas** y **consecuencias**.

## Índice

| ADR                                       | Título                                                  |
| ----------------------------------------- | ------------------------------------------------------- |
| [0001](./0001-module-boundaries.md)       | Límites de módulos y grafo de dependencias              |
| [0002](./0002-providers.md)               | Providers: registro, capacidades y selección por nombre |
| [0003](./0003-persistence.md)             | Persistencia: grafo, vector y caché                     |
| [0004](./0004-identity-and-provenance.md) | Identidad determinista, evidencia y peso vs. confianza  |
| [0005](./0005-runtime.md)                 | Runtime: navegador frente a Node.js                     |
| [0006](./0006-language.md)                | Lenguaje: TypeScript y servicios Python remotos         |

## Grafo de dependencias entre paquetes núcleo

Las flechas indican **dependencias permitidas** (`A → B` significa que `A` puede importar `B`).
No hay aristas inversas ni ciclos.

```mermaid
flowchart BT
  gm["@caeher/knowledge-graph-graph-model"]
  ct["@caeher/knowledge-graph-contracts"]
  es["@caeher/knowledge-graph-event-system"]
  qe["@caeher/knowledge-graph-query-engine"]
  me["@caeher/knowledge-graph-memory-engine"]
  pl["@caeher/knowledge-graph-pipeline"]
  co["@caeher/knowledge-graph"]
  ps["@caeher/knowledge-graph-plugin-system"]
  ic["@caeher/knowledge-graph-interaction-controller"]

  ct --> gm
  es --> ct
  qe --> gm
  qe --> ct
  me --> gm
  me --> ct
  pl --> gm
  pl --> ct
  pl --> es
  co --> gm
  co --> ct
  co --> es
  co --> pl
  co --> qe
  co --> me
  ps --> gm
  ps --> ct
  ps --> es
  ps --> qe
  ps --> pl
  ps --> co
  ic --> gm
  ic --> qe
```

### Capas (de abajo hacia arriba)

| Capa | Paquetes                 | Rol                                                       |
| ---- | ------------------------ | --------------------------------------------------------- |
| 0    | `graph-model`            | Modelo de dominio sin orquestación ni I/O                 |
| 1    | `contracts`              | Contratos de providers y tipos compartidos de integración |
| 2    | `event-system`           | Bus de eventos tipado                                     |
| 2    | `query-engine`           | Consultas y subgrafos sobre el modelo                     |
| 2    | `memory-engine`          | Estado del grafo en memoria compartido                    |
| 2    | `pipeline`               | Motor de etapas de procesamiento                          |
| 3    | `core`                   | API pública, composición e inyección de dependencias      |
| 4    | `plugin-system`          | Carga y retirada de plugins externos                      |
| 3    | `interaction-controller` | Estado de interacción agnóstico del framework             |

Los paquetes en `packages/providers/*`, `packages/storage/*`, `packages/adapters/*`,
`apps/*` y `examples/*` **consumen** el núcleo y **implementan** contratos; no forman
parte del grafo interno anterior.

### Coherencia con ESLint

La regla `architecture/core-boundaries` (véase `tooling/eslint-boundaries.mjs` y el README)
prohíbe que los paquetes núcleo importen o reexporten código de `providers`, `storage` o
`adapters` (por ruta relativa, por segmento de nombre o por nombre declarado en el
`package.json` del paquete), y que dependan de otro paquete núcleo fuera del grafo anterior.
Las pruebas (`tests/`) quedan exentas.

Para comprobar ausencia de ciclos: el orden topológico
`graph-model` → `contracts` → (`event-system`, `query-engine`, `memory-engine`) → `pipeline` → `core` → `plugin-system`,
con `interaction-controller` después de `query-engine`, recorre cada arista una sola vez.
