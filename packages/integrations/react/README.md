# @caeher/knowledge-graph-integration-react

Capa fina de React sobre `@caeher/knowledge-graph-interaction-controller`. La lógica
de exploración permanece en el controlador; aquí solo hay contexto y hooks.

`react` es `peerDependency` (>= 18). Compatible con SSR: no toca `window` ni
`document`, y los selectores usan `useSyncExternalStore`.

## Uso

```js
import { createInteractionController } from '@caeher/knowledge-graph-interaction-controller';
import {
  InteractionProvider,
  useInteractionSelector,
  useInteractionQuery,
  useInteractionSearch,
} from '@caeher/knowledge-graph-integration-react';

const controller = createInteractionController({ graph });
```

Un selector no vuelve a renderizar el componente si su valor no cambia. Las
consultas se cancelan al desmontar o al cambiar las dependencias.

Pasa el `signal` de la consulta al controlador para que descarte la respuesta:
`(store, signal) => store.highlightNeighbors(ids, { signal })`.

Ejemplo ejecutable en `example/` (React llega por CDN).
