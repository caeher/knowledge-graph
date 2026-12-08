import { compareIds } from '@caeher/knowledge-graph-contracts';

import type {
  GraphLayout,
  LayoutComputeInput,
  LayoutPosition,
} from './layout-types.js';

export function sortedNodeIds(input: LayoutComputeInput): string[] {
  return input.nodes.map((node) => node.id).sort(compareIds);
}

export function copyPosition(position: LayoutPosition): LayoutPosition {
  assertFinitePosition(position);
  if (position.z === undefined) {
    return { x: position.x, y: position.y };
  }
  return { x: position.x, y: position.y, z: position.z };
}

export function assertFinitePosition(position: LayoutPosition): void {
  if (
    !Number.isFinite(position.x) ||
    !Number.isFinite(position.y) ||
    (position.z !== undefined && !Number.isFinite(position.z))
  ) {
    throw new TypeError('Layout positions must be finite numbers.');
  }
}

export function assertFiniteLayout(layout: GraphLayout): void {
  for (const position of Object.values(layout.positions)) {
    if (position === undefined) {
      continue;
    }
    assertFinitePosition(position);
  }
  const { bounds } = layout;
  if (
    !Number.isFinite(bounds.minX) ||
    !Number.isFinite(bounds.minY) ||
    !Number.isFinite(bounds.maxX) ||
    !Number.isFinite(bounds.maxY) ||
    (bounds.minZ !== undefined && !Number.isFinite(bounds.minZ)) ||
    (bounds.maxZ !== undefined && !Number.isFinite(bounds.maxZ))
  ) {
    throw new TypeError('Layout bounds must be finite numbers.');
  }
}

export function isFixed(input: LayoutComputeInput, nodeId: string): boolean {
  return input.fixedPositions?.[nodeId] !== undefined;
}

export function previousPosition(
  input: LayoutComputeInput,
  nodeId: string,
): LayoutPosition | undefined {
  if (input.options?.incremental !== true) {
    return undefined;
  }
  const previous = input.previous?.positions[nodeId];
  return previous === undefined ? undefined : copyPosition(previous);
}

export function movableNodeIds(input: LayoutComputeInput): string[] {
  return sortedNodeIds(input).filter((id) => {
    if (isFixed(input, id)) {
      return false;
    }
    return previousPosition(input, id) === undefined;
  });
}

export function applyZ(
  position: LayoutPosition,
  z: number | undefined,
): LayoutPosition {
  if (z === undefined || !Number.isFinite(z) || position.z !== undefined) {
    return position;
  }
  return { x: position.x, y: position.y, z };
}
