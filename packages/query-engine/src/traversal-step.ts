import type { GraphStorageTraversalStep } from '@caeher/knowledge-graph-contracts';

export interface TraversalStepFingerprint {
  readonly kind: GraphStorageTraversalStep['kind'];
  readonly id: string;
  readonly depth: number;
}

export function fingerprintTraversalStep(
  step: GraphStorageTraversalStep,
): TraversalStepFingerprint {
  if (step.kind === 'node') {
    return { kind: 'node', id: step.node.id, depth: step.depth };
  }
  return { kind: 'edge', id: step.edge.id, depth: step.depth };
}

export function traversalStepsEqual(
  left: readonly GraphStorageTraversalStep[],
  right: readonly GraphStorageTraversalStep[],
): boolean {
  if (left.length !== right.length) {
    return false;
  }
  for (let index = 0; index < left.length; index += 1) {
    const a = fingerprintTraversalStep(left[index]!);
    const b = fingerprintTraversalStep(right[index]!);
    if (a.kind !== b.kind || a.id !== b.id || a.depth !== b.depth) {
      return false;
    }
  }
  return true;
}
