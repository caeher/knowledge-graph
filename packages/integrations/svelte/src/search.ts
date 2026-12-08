import { onMount } from 'svelte';
import type { Readable } from 'svelte/store';

import { getInteractionController } from './context.js';
import { interactionSelector } from './selector.js';

/** Busca desde que se monta el componente y cada vez que cambia `term`. */
export function interactionSearch(
  term: Readable<string>,
): Readable<readonly string[]> {
  const controller = getInteractionController();
  onMount(() =>
    term.subscribe((value) => {
      controller.search(value);
    }),
  );
  return interactionSelector((state) => state.searchResults);
}
