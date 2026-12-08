<script>
  import { setInteractionController } from '@caeher/knowledge-graph-integration-svelte';

  import Explorer from './Explorer.svelte';
  import { controller } from './graph.js';

  setInteractionController(controller);
</script>

<Explorer />
