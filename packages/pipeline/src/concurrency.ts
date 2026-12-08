import { KnowledgeGraphCancelledError } from '@caeher/knowledge-graph-contracts';

export function assertNotAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new KnowledgeGraphCancelledError('Pipeline execution was cancelled.');
  }
}

/**
 * Ejecuta `fn` sobre cada elemento con un límite de concurrencia. Tras el primer error
 * o la cancelación no inicia más elementos y espera a los que están en curso.
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  signal: AbortSignal,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  const failures: unknown[] = [];
  let nextIndex = 0;

  const worker = async (): Promise<void> => {
    while (nextIndex < items.length && failures.length === 0) {
      const index = nextIndex;
      nextIndex += 1;
      try {
        assertNotAborted(signal);
        results[index] = await fn(items[index] as T, index);
      } catch (error) {
        failures.push(error);
      }
    }
  };

  const limit = Math.max(1, Math.floor(concurrency) || 1);
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
  if (failures.length > 0) {
    throw failures[0];
  }
  return results;
}
