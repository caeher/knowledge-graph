import { onMount } from 'svelte';
import { readonly, writable, type Readable } from 'svelte/store';
import {
  shallowEqual,
  type InteractionController,
} from '@caeher/knowledge-graph-interaction-controller';

import { getInteractionController } from './context.js';
import {
  IDLE_QUERY_RESULT,
  type InteractionQueryResult,
} from './query-status.js';

/**
 * Consulta al montar el componente y cada vez que cambia `params`. La anterior
 * se cancela, igual que la pendiente al destruirlo.
 */
export function interactionQuery<P, T>(
  query: (
    controller: InteractionController,
    signal: AbortSignal,
    params: P,
  ) => Promise<T>,
  params: Readable<P>,
): Readable<InteractionQueryResult<T>> {
  const controller = getInteractionController();
  const result = writable<InteractionQueryResult<T>>(IDLE_QUERY_RESULT);

  const run = (value: P): AbortController => {
    const abort = new AbortController();
    const { signal } = abort;
    result.set({ data: undefined, error: undefined, status: 'loading' });
    // Dentro de la promesa, un error síncrono también llega a `error`.
    new Promise<T>((resolve) => {
      resolve(query(controller, signal, value));
    }).then(
      (data) => {
        if (!signal.aborted) {
          result.set({ data, error: undefined, status: 'success' });
        }
      },
      (error: unknown) => {
        if (!signal.aborted) {
          result.set({ data: undefined, error, status: 'error' });
        }
      },
    );
    return abort;
  };

  onMount(() => {
    let current: {
      readonly params: P;
      readonly abort: AbortController;
    } | null = null;
    const stop = params.subscribe((value) => {
      // Un store notifica cualquier objeto: se comparan sus valores.
      if (current !== null && shallowEqual(current.params, value)) {
        return;
      }
      current?.abort.abort();
      current = { params: value, abort: run(value) };
    });
    return () => {
      stop();
      current?.abort.abort();
    };
  });

  return readonly(result);
}
