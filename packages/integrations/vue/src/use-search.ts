import { watch } from 'vue';
import type { ComputedRef } from 'vue';

import { useInteractionController } from './use-controller.js';
import { useInteractionSelector } from './use-selector.js';

export function useInteractionSearch(
  query: () => string,
): ComputedRef<readonly string[]> {
  const controller = useInteractionController();
  watch(
    query,
    (value) => {
      controller.search(value);
    },
    { immediate: true },
  );
  return useInteractionSelector((state) => state.searchResults);
}
