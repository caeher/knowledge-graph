import { KnowledgeGraphCancelledError } from '@caeher/knowledge-graph-contracts';

export class ProcessingTimeoutError extends Error {}

/**
 * Limita la duración y atiende la cancelación. La señal que recibe `operation` se activa
 * en ambos casos, para que deje de trabajar y libere sus recursos.
 */
export async function withProcessingTimeout<T>(
  maxProcessingMs: number,
  parentSignal: AbortSignal,
  operation: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const cancel = () => {
    controller.abort(
      new KnowledgeGraphCancelledError('Document parsing was cancelled.'),
    );
  };
  const timeout = setTimeout(() => {
    controller.abort(new ProcessingTimeoutError());
  }, maxProcessingMs);
  parentSignal.addEventListener('abort', cancel, { once: true });
  if (parentSignal.aborted) {
    cancel();
  }
  const { signal } = controller;
  try {
    signal.throwIfAborted();
    const aborted = new Promise<never>((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason as Error), {
        once: true,
      });
    });
    return await Promise.race([operation(signal), aborted]);
  } finally {
    clearTimeout(timeout);
    parentSignal.removeEventListener('abort', cancel);
  }
}
