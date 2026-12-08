import { KnowledgeGraphCancelledError } from '@knowledge-graph/contracts';

export function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new KnowledgeGraphCancelledError('Code parse was cancelled.', {
      cause: signal.reason,
    });
  }
}
