import { KnowledgeGraphCancelledError } from '@caeher/knowledge-graph-contracts';

export function assertNotCancelled(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new KnowledgeGraphCancelledError('Graph query was cancelled.');
  }
}
