import { useEffect, useState } from 'react';
import type { InteractionController } from '@caeher/knowledge-graph-interaction-controller';

import {
  IDLE_QUERY_RESULT,
  type InteractionQueryResult,
} from './query-status.js';
import { useInteractionController } from './use-controller.js';

export function useInteractionQuery<T>(
  query: (controller: InteractionController, signal: AbortSignal) => Promise<T>,
  deps: readonly unknown[],
): InteractionQueryResult<T> {
  const controller = useInteractionController();
  const [result, setResult] =
    useState<InteractionQueryResult<T>>(IDLE_QUERY_RESULT);

  useEffect(() => {
    const abort = new AbortController();
    setResult({ data: undefined, error: undefined, status: 'loading' });
    // Dentro de la promesa, un error síncrono también llega a `error`.
    new Promise<T>((resolve) => {
      resolve(query(controller, abort.signal));
    }).then(
      (data) => {
        if (!abort.signal.aborted) {
          setResult({ data, error: undefined, status: 'success' });
        }
      },
      (error: unknown) => {
        if (!abort.signal.aborted) {
          setResult({ data: undefined, error, status: 'error' });
        }
      },
    );
    return () => {
      abort.abort();
    };
  }, [controller, ...deps]);

  return result;
}
