import { KnowledgeGraphCancelledError } from '@caeher/knowledge-graph-contracts';

import type { LayoutStepState } from './layout-types.js';

export function assertLayoutActive(
  signal: AbortSignal,
  state: LayoutStepState | undefined,
): void {
  if (signal.aborted || state?.cancelled === true) {
    throw new KnowledgeGraphCancelledError('Layout computation was cancelled.');
  }
}

export function cancelLayoutStep(state: LayoutStepState): LayoutStepState {
  return { ...state, cancelled: true, done: true };
}
