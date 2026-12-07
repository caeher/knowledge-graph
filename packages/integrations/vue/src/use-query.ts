import { computed, onUnmounted, shallowRef, watch } from 'vue';
import type { ComputedRef } from 'vue';
import type { InteractionController } from '@knowledge-graph/interaction-controller';

import {
  IDLE_QUERY_RESULT,
  type InteractionQueryResult,
} from './query-status.js';
import { useInteractionController } from './use-controller.js';

export function useInteractionQuery<T>(
  query: (controller: InteractionController, signal: AbortSignal) => Promise<T>,
  deps: () => readonly unknown[],
): ComputedRef<InteractionQueryResult<T>> {
  const controller = useInteractionController();
  const result = shallowRef<InteractionQueryResult<T>>(IDLE_QUERY_RESULT);
  let abort: AbortController | undefined;

  const stop = watch(
    deps,
    () => {
      abort?.abort();
      abort = new AbortController();
      const signal = abort.signal;
      result.value = { data: undefined, error: undefined, status: 'loading' };
      query(controller, signal).then(
        (data) => {
          if (!signal.aborted) {
            result.value = { data, error: undefined, status: 'success' };
          }
        },
        (error: unknown) => {
          if (!signal.aborted) {
            result.value = { data: undefined, error, status: 'error' };
          }
        },
      );
    },
    { immediate: true },
  );

  onUnmounted(() => {
    stop();
    abort?.abort();
  });

  return computed(() => result.value);
}
