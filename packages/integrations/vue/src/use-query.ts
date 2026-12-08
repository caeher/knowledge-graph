import { computed, shallowRef, watch } from 'vue';
import type { ComputedRef, ShallowRef } from 'vue';
import type { InteractionController } from '@caeher/knowledge-graph-interaction-controller';

import {
  IDLE_QUERY_RESULT,
  type InteractionQueryResult,
} from './query-status.js';
import { useInteractionController } from './use-controller.js';
import { whileMounted } from './while-mounted.js';

export function useInteractionQuery<T>(
  query: (controller: InteractionController, signal: AbortSignal) => Promise<T>,
  deps: () => readonly unknown[],
): ComputedRef<InteractionQueryResult<T>> {
  const controller = useInteractionController();
  const result: ShallowRef<InteractionQueryResult<T>> =
    shallowRef(IDLE_QUERY_RESULT);

  const run = (): AbortController => {
    const abort = new AbortController();
    const { signal } = abort;
    result.value = { data: undefined, error: undefined, status: 'loading' };
    // Dentro de la promesa, un error síncrono también llega a `error`.
    new Promise<T>((resolve) => {
      resolve(query(controller, signal));
    }).then(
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
    return abort;
  };

  whileMounted(() => {
    let previous: readonly unknown[] = [...deps()];
    let abort = run();
    const stop = watch(
      () => [...deps()],
      (next) => {
        // `deps` crea una lista nueva cada vez: se comparan sus valores.
        if (
          next.length === previous.length &&
          next.every((value, index) => Object.is(value, previous[index]))
        ) {
          return;
        }
        previous = next;
        abort.abort();
        abort = run();
      },
    );
    return () => {
      stop();
      abort.abort();
    };
  });

  return computed(() => result.value);
}
