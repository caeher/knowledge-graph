import type { GraphSnapshot } from '@caeher/knowledge-graph-graph-model';

import type {
  LayoutAlgorithm,
  LayoutComputeInput,
  LayoutComputeOptions,
  GraphLayout,
  LayoutPosition,
} from './layout-types.js';

export interface LayoutInputFromSnapshotOptions {
  readonly options?: LayoutComputeOptions;
  readonly previous?: GraphLayout;
  readonly fixedPositions?: { readonly [nodeId: string]: LayoutPosition };
}

export function layoutInputFromSnapshot(
  snapshot: GraphSnapshot,
  algorithm: LayoutAlgorithm,
  extras: LayoutInputFromSnapshotOptions = {},
): LayoutComputeInput {
  const input: LayoutComputeInput = {
    algorithm,
    nodes: snapshot.nodes.map((node) => ({ id: node.id })),
    edges: snapshot.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      directed: edge.directed,
      weight: edge.weight,
    })),
  };
  if (extras.options !== undefined) {
    return {
      ...input,
      options: extras.options,
      ...(extras.previous !== undefined ? { previous: extras.previous } : {}),
      ...(extras.fixedPositions !== undefined
        ? { fixedPositions: extras.fixedPositions }
        : {}),
    };
  }
  if (extras.previous !== undefined && extras.fixedPositions !== undefined) {
    return {
      ...input,
      previous: extras.previous,
      fixedPositions: extras.fixedPositions,
    };
  }
  if (extras.previous !== undefined) {
    return { ...input, previous: extras.previous };
  }
  if (extras.fixedPositions !== undefined) {
    return { ...input, fixedPositions: extras.fixedPositions };
  }
  return input;
}
