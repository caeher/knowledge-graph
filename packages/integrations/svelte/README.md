# @caeher/knowledge-graph-integration-svelte

Capa fina de Svelte sobre `@caeher/knowledge-graph-interaction-controller`. Todo son
stores que cumplen el contrato de suscripción de Svelte, así que se leen con
`$store`. La lógica permanece en el controlador.

`svelte` es `peerDependency` (>= 5). Compatible con SSR: no toca `window` ni
`document`, y las búsquedas y consultas empiezan al montar.

## Uso

Un componente superior comparte el controlador con
`setInteractionController(controller)`. Sus descendientes crean los stores al
inicializarse:

```svelte
<script>
  import { toStore } from 'svelte/store';
  import {
    graphView,
    interactionQuery,
    interactionSearch,
    interactionSelector,
  } from '@caeher/knowledge-graph-integration-svelte';

  let term = $state('');
  const view = graphView();
  const selection = interactionSelector((state) => state.selection);
  const results = interactionSearch(toStore(() => term));
  const neighbors = interactionQuery(
    (store, signal, ids) => store.highlightNeighbors(ids, { signal }),
    selection,
  );
</script>

<p>{$selection.join()} · {$neighbors.status}</p>
```

Los parámetros de búsquedas y consultas también son stores; `toStore` convierte
el estado con runes. Un selector no notifica si su valor no cambia. Svelte
libera las suscripciones al destruir el componente, y las consultas se cancelan
entonces o al cambiar sus parámetros.

Ejemplo ejecutable en `example/`.
