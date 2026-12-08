import type { ProcessingContext } from '@caeher/knowledge-graph-contracts';
import {
  normalizeGraphSnapshotInput,
  type GraphSnapshot,
} from '@caeher/knowledge-graph-graph-model';

import {
  layoutInputFromSnapshot,
  type LayoutAlgorithm,
  type LayoutComputeInput,
  type LayoutComputeOptions,
  type LayoutPosition,
} from '../src/index.js';

export const ctx: ProcessingContext = {
  workspace: { root: 'test' },
  logger: { debug() {}, info() {}, warn() {}, error() {} },
  signal: new AbortController().signal,
  executionId: 'layout-test',
};

export function chainSnapshot(): GraphSnapshot {
  return normalizeGraphSnapshotInput({
    nodes: [
      { id: 'n-c', type: 'entity', label: 'C' },
      { id: 'n-a', type: 'entity', label: 'A' },
      { id: 'n-b', type: 'entity', label: 'B' },
    ],
    edges: [
      {
        id: 'e-ab',
        source: 'n-a',
        target: 'n-b',
        type: 'LINK',
        directed: true,
        weight: 1,
      },
      {
        id: 'e-bc',
        source: 'n-b',
        target: 'n-c',
        type: 'LINK',
        directed: true,
        weight: 1,
      },
    ],
  });
}

export function cycleSnapshot(): GraphSnapshot {
  return normalizeGraphSnapshotInput({
    nodes: [
      { id: 'n-a', type: 'entity', label: 'A' },
      { id: 'n-b', type: 'entity', label: 'B' },
      { id: 'n-c', type: 'entity', label: 'C' },
    ],
    edges: [
      {
        id: 'e-ab',
        source: 'n-a',
        target: 'n-b',
        type: 'LINK',
        directed: true,
      },
      {
        id: 'e-bc',
        source: 'n-b',
        target: 'n-c',
        type: 'LINK',
        directed: true,
      },
      {
        id: 'e-ca',
        source: 'n-c',
        target: 'n-a',
        type: 'LINK',
        directed: true,
      },
    ],
  });
}

export function inputFor(
  snapshot: GraphSnapshot,
  algorithm: LayoutAlgorithm,
  options?: LayoutComputeOptions,
  fixedPositions?: { readonly [nodeId: string]: LayoutPosition },
): LayoutComputeInput {
  return layoutInputFromSnapshot(snapshot, algorithm, {
    ...(options !== undefined ? { options } : {}),
    ...(fixedPositions !== undefined ? { fixedPositions } : {}),
  });
}

export function shuffledChainInput(
  algorithm: LayoutAlgorithm,
): LayoutComputeInput {
  const snapshot = chainSnapshot();
  return {
    algorithm,
    nodes: [...snapshot.nodes].reverse().map((node) => ({ id: node.id })),
    edges: [...snapshot.edges].reverse().map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      directed: edge.directed,
      weight: edge.weight,
    })),
  };
}

export function isFinitePosition(
  position: LayoutPosition | undefined,
): boolean {
  if (position === undefined) {
    return false;
  }
  return (
    Number.isFinite(position.x) &&
    Number.isFinite(position.y) &&
    (position.z === undefined || Number.isFinite(position.z))
  );
}
