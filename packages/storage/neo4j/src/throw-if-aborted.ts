import { KnowledgeGraphCancelledError } from '@caeher/knowledge-graph-contracts';

export function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new KnowledgeGraphCancelledError(
      'Graph storage operation was cancelled.',
      {
        cause: signal.reason,
      },
    );
  }
}
