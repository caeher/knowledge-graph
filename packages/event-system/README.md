# @caeher/knowledge-graph-event-system

Bus de eventos tipado para el ciclo de vida del grafo, pipelines y providers.
Desacopla observadores (apps, plugins, controladores) del núcleo sin usar `any`
en los payloads.

## Eventos incluidos

- **Providers:** `provider:registered`, `provider:initialized`, `provider:error`
- **Pipeline:** `pipeline:started`, `pipeline:completed`, `pipeline:failed`
- **Documentos:** `document:added`, `document:updated`, `document:removed`
- **Nodos:** `node:created`, `node:updated`, `node:removed`, `node:merged`
- **Relaciones:** `relationship:created`, `relationship:updated`, `relationship:removed`
- **Comunidades:** `community:detected`, `community:updated`
- **Grafo:** `graph:updated`, `graph:imported`, `graph:exported`
- **Layout:** `layout:computed`
- **Lotes:** `batch:completed` (resumen al cerrar un `batch`)

## Uso

```ts
import {
  KNOWLEDGE_GRAPH_ALL_EVENTS,
  createEventBus,
} from '@caeher/knowledge-graph-event-system';

const bus = createEventBus();

const unsubscribe = bus.on('node:created', ({ node }) => {
  console.info(node.id);
});

bus.on(KNOWLEDGE_GRAPH_ALL_EVENTS, (event) => {
  console.debug(event.type, event.payload);
});

bus.batch((scoped) => {
  // Las emisiones se agrupan; al salir se emite un único batch:completed.
  scoped.emit('document:added', {
    document: { id: 'doc-1', metadata: {} },
  });
});

unsubscribe();
```

## Ampliación de tipos

```ts
declare module '@caeher/knowledge-graph-event-system' {
  interface KnowledgeGraphEventMapAugmentation {
    readonly 'app:ready': { readonly revision: string };
  }
}
```

Los errores en un listener no interrumpen al resto ni a quien emite. Cancelar una
suscripción (incluso durante una emisión) solo afecta a ese listener.

## Dependencias

Solo `@caeher/knowledge-graph-contracts` (tipos de dominio y errores). Sin providers,
storage ni adapters.
