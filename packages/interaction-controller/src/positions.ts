import { DEFAULT_POSITIONS } from './defaults.js';
import type {
  InteractionNodePosition,
  InteractionPositions,
} from './types.js';

function isFinitePosition(
  position: InteractionNodePosition,
): boolean {
  return (
    Number.isFinite(position.x) &&
    Number.isFinite(position.y) &&
    (position.z === undefined || Number.isFinite(position.z))
  );
}

function copyPosition(
  position: InteractionNodePosition,
): InteractionNodePosition {
  if (position.z === undefined) {
    return { x: position.x, y: position.y };
  }
  return { x: position.x, y: position.y, z: position.z };
}

export function sanitizePositions(
  positions: InteractionPositions,
): InteractionPositions {
  const nodes: { [nodeId: string]: InteractionNodePosition } = {};
  for (const [id, position] of Object.entries(positions.nodes)) {
    if (isFinitePosition(position)) {
      nodes[id] = copyPosition(position);
    }
  }
  return Object.keys(nodes).length === 0 ? DEFAULT_POSITIONS : { nodes };
}

export function positionsEqual(
  left: InteractionPositions,
  right: InteractionPositions,
): boolean {
  const leftIds = Object.keys(left.nodes);
  const rightIds = Object.keys(right.nodes);
  if (leftIds.length !== rightIds.length) {
    return false;
  }
  for (const id of leftIds) {
    const leftPos = left.nodes[id];
    const rightPos = right.nodes[id];
    if (rightPos === undefined || leftPos === undefined) {
      return false;
    }
    if (
      leftPos.x !== rightPos.x ||
      leftPos.y !== rightPos.y ||
      leftPos.z !== rightPos.z
    ) {
      return false;
    }
  }
  return true;
}

export function filterPositionsToIds(
  positions: InteractionPositions,
  nodeIds: ReadonlySet<string>,
): InteractionPositions {
  const nodes: { [nodeId: string]: InteractionNodePosition } = {};
  for (const [id, position] of Object.entries(positions.nodes)) {
    if (nodeIds.has(id)) {
      nodes[id] = position;
    }
  }
  return Object.keys(nodes).length === 0 ? DEFAULT_POSITIONS : { nodes };
}

export function centroidOf(
  nodeIds: readonly string[],
  positions: InteractionPositions,
): InteractionNodePosition | undefined {
  let x = 0;
  let y = 0;
  let z = 0;
  let count = 0;
  let hasZ = false;
  for (const id of nodeIds) {
    const position = positions.nodes[id];
    if (position === undefined) {
      continue;
    }
    x += position.x;
    y += position.y;
    if (position.z !== undefined) {
      z += position.z;
      hasZ = true;
    }
    count += 1;
  }
  if (count === 0) {
    return undefined;
  }
  const next: InteractionNodePosition = { x: x / count, y: y / count };
  if (hasZ) {
    return { ...next, z: z / count };
  }
  return next;
}
