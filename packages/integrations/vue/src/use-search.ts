import { watch } from 'vue';
import type { ComputedRef } from 'vue';

import { useInteractionController } from './use-controller.js';
import { useInteractionSelector } from './use-selector.js';
import { whileMounted } from './while-mounted.js';

export function useInteractionSearch(
  query: () => string,
): ComputedRef<readonly string[]> {
  const controller = useInteractionController();
  const results = useInteractionSelector((state) => state.searchResults);
  whileMounted(() =>
    watch(
      query,
      (value) => {
        controller.search(value);
      },
      { immediate: true },
    ),
  );
  return results;
}
