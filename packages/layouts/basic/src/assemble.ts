import type { JsonObject } from '@caeher/knowledge-graph-graph-model';

import { computeBounds } from './bounds.js';
import { createFreeSpots, minimumGap } from './free-spots.js';
import type {
  GraphLayout,
  LayoutAlgorithm,
  LayoutComputeInput,
  LayoutPosition,
} from './layout-types.js';
import { layoutParameters } from './parameters.js';
import {
  applyZ,
  assertFiniteLayout,
  copyPosition,
  isFixed,
  previousPosition,
  sortedNodeIds,
} from './positions.js';

export function assembleLayout(
  algorithm: LayoutAlgorithm,
  input: LayoutComputeInput,
  computed: { readonly [nodeId: string]: LayoutPosition },
  extras: JsonObject = {},
): GraphLayout {
  const planeZ = input.options?.z;
  const positions: { [nodeId: string]: LayoutPosition } = {};
  const pending: string[] = [];
  for (const nodeId of sortedNodeIds(input)) {
    const fixed = input.fixedPositions?.[nodeId];
    if (fixed !== undefined && isFixed(input, nodeId)) {
      positions[nodeId] = copyPosition(fixed);
      continue;
    }
    const reused = previousPosition(input, nodeId);
    if (reused !== undefined) {
      positions[nodeId] = applyZ(reused, planeZ);
      continue;
    }
    pending.push(nodeId);
  }
  // Lo nuevo no puede caer encima de un nodo fijo o reutilizado.
  const spots = createFreeSpots(Object.values(positions), minimumGap(input));
  for (const nodeId of pending) {
    const placed = computed[nodeId];
    positions[nodeId] = applyZ(
      placed === undefined ? { x: 0, y: 0 } : spots.take(placed),
      planeZ,
    );
  }
  const layout: GraphLayout = {
    algorithm,
    positions,
    bounds: computeBounds(positions),
    parameters: layoutParameters(algorithm, input, extras),
  };
  assertFiniteLayout(layout);
  return layout;
}
