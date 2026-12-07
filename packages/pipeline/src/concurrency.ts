import { KnowledgeGraphCancelledError } from '@knowledge-graph/contracts';

export function assertNotAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new KnowledgeGraphCancelledError('Pipeline execution was cancelled.');
  }
}

/** Ejecuta `fn` sobre cada elemento con un límite de concurrencia y soporte de cancelación. */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  signal: AbortSignal,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) {
    return [];
  }
  const limit = Math.max(1, concurrency);
  const results: R[] = new Array(items.length);
  let nextIndex = 0;
  let active = 0;
  let rejection: unknown;

  return new Promise<R[]>((resolve, reject) => {
    const finalize = (error?: unknown) => {
      if (error !== undefined) {
        rejection = error;
      }
      if (rejection !== undefined && active === 0) {
        reject(rejection);
      } else if (
        rejection === undefined &&
        nextIndex >= items.length &&
        active === 0
      ) {
        resolve(results);
      }
    };

    const launch = () => {
      while (active < limit && nextIndex < items.length) {
        if (signal.aborted) {
          finalize(
            new KnowledgeGraphCancelledError(
              'Pipeline execution was cancelled.',
            ),
          );
          return;
        }
        const current = nextIndex;
        nextIndex += 1;
        active += 1;
        const item = items[current];
        if (item === undefined) {
          active -= 1;
          continue;
        }
        fn(item, current)
          .then((value) => {
            results[current] = value;
            active -= 1;
            launch();
            finalize();
          })
          .catch((error: unknown) => {
            active -= 1;
            finalize(error);
          });
      }
    };

    launch();
  });
}
