import type {
  GraphViewElements,
  GraphViewPosition,
  GraphViewPositions,
} from './types.js';

function isFinitePosition(position: GraphViewPosition): boolean {
  return (
    Number.isFinite(position.x) &&
    Number.isFinite(position.y) &&
    (position.z === undefined || Number.isFinite(position.z))
  );
}

export function filterPositions(
  elements: GraphViewElements,
  positions: GraphViewPositions | undefined,
): GraphViewPositions {
  if (positions === undefined) {
    return { nodes: {} };
  }
  const allowed = new Set(elements.nodes.map((node) => node.id));
  const nodes: { [id: string]: GraphViewPosition } = {};
  for (const [id, position] of Object.entries(positions.nodes)) {
    if (!allowed.has(id) || !isFinitePosition(position)) {
      continue;
    }
    if (position.z === undefined) {
      nodes[id] = { x: position.x, y: position.y };
    } else {
      nodes[id] = { x: position.x, y: position.y, z: position.z };
    }
  }
  return { nodes };
}
