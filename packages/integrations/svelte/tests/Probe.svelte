<script>
  import { toStore } from 'svelte/store';
  import {
    graphView,
    interactionQuery,
    interactionSearch,
    interactionSelector,
    setInteractionController,
  } from '../src/index.js';

  const { setup } = $props();
  // svelte-ignore state_referenced_locally
  const { controller, query, onRender } = setup;
  // svelte-ignore state_referenced_locally
  let inputs = $state.raw(setup.inputs);
  export function update(next) {
    inputs = next;
  }

  setInteractionController(controller);
  const selection = interactionSelector((state) => ({ ids: state.selection }));
  const zoom = interactionSelector((state) => state.viewport.zoom);
  const view = graphView();
  const results = interactionSearch(toStore(() => inputs.term));
  const answer = interactionQuery(
    (store, signal, [key]) => query(store, signal, key),
    toStore(() => [inputs.key]),
  );

  function render(part, text) {
    onRender(part);
    return text;
  }
</script>

<p data-part="selection">{render('selection', $selection.ids.join())}</p>
<p data-part="zoom">{render('zoom', $zoom)}</p>
<p data-part="nodes">{render('nodes', $view.elements.nodes.length)}</p>
<p data-part="results">{$results.join()}</p>
<p data-part="query">{$answer.status}:{$answer.data ?? $answer.error ?? ''}</p>
