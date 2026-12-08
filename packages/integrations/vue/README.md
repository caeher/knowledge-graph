# @caeher/knowledge-graph-integration-vue

Capa fina de Vue 3 sobre `@caeher/knowledge-graph-interaction-controller`. Plugin y
composables equivalentes a los hooks de React. La lógica permanece en el
controlador.

`vue` es `peerDependency` (>= 3.2). Compatible con SSR: no toca `window` ni
`document`, y las suscripciones, búsquedas y consultas empiezan al montar.

## Uso

```js
import { createInteractionController } from '@caeher/knowledge-graph-interaction-controller';
import {
  createInteractionPlugin,
  useInteractionSelector,
  useInteractionQuery,
  useInteractionSearch,
} from '@caeher/knowledge-graph-integration-vue';

const controller = createInteractionController({ graph });
app.use(createInteractionPlugin(controller));
```

Un selector no notifica si su valor no cambia. Las consultas se cancelan al
desmontar o al cambiar las dependencias.

Pasa el `signal` de la consulta al controlador para que descarte la respuesta:
`(store, signal) => store.highlightNeighbors(ids, { signal })`.

Ejemplo ejecutable en `example/` (Vue llega por CDN).
