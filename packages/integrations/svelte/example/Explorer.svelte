<script>
  import { writable } from 'svelte/store';
  import {
    getInteractionController,
    graphView,
    interactionQuery,
    interactionSearch,
    interactionSelector,
  } from '@caeher/knowledge-graph-integration-svelte';

  const controller = getInteractionController();
  const term = writable('');
  const view = graphView();
  const selection = interactionSelector((state) => state.selection);
  const results = interactionSearch(term);
  // Los vecinos se consultan de nuevo con cada selección.
  const neighbors = interactionQuery(
    (store, signal, ids) => store.highlightNeighbors(ids, { signal }),
    selection,
  );
</script>

<label>Buscar <input bind:value={$term} /></label>
{#each $view.elements.nodes as node (node.id)}
  <button
    onclick={() => controller.dispatch({ type: 'select', nodeIds: [node.id] })}
  >
    {node.label}
  </button>
{/each}
<p>Selección: {$selection.join()}</p>
<p>Resultados: {$results.join()}</p>
<p>
  Consulta: {$neighbors.status}
  {$neighbors.data?.highlightedNeighbors.join() ?? ''}
</p>
