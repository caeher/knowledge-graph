import { KnowledgeGraphCancelledError } from './errors.js';

/** Todo provider la llama antes de empezar: una señal abortada no debe iniciar trabajo. */
export function assertNotCancelled(ctx: {
  readonly signal: AbortSignal;
}): void {
  if (ctx.signal.aborted) {
    throw new KnowledgeGraphCancelledError('The operation was cancelled.', {
      cause: ctx.signal.reason,
    });
  }
}
