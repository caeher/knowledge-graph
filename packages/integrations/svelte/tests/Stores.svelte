<script>
  import {
    graphView,
    interactionSelector,
    setInteractionController,
  } from '../src/index.js';

  const { controller } = $props();
  // svelte-ignore state_referenced_locally
  setInteractionController(controller);
  export const selection = interactionSelector((state) => state.selection);
  export const view = graphView();
</script>
