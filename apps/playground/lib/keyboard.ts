import type { GraphSnapshot } from '@caeher/knowledge-graph-graph-model';
import type { InteractionPositions } from '@caeher/knowledge-graph-interaction-controller';

const DIRECTIONS: Record<string, readonly [number, number]> = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowDown: [0, 1],
  ArrowUp: [0, -1],
};

export const isArrow = (key: string): boolean => Object.hasOwn(DIRECTIONS, key);

/**
 * Nodo al que lleva una flecha: el más cercano en esa dirección, con preferencia por los
 * vecinos. Sin selección, empieza por el que tiene más relaciones.
 */
export function nextNode(
  key: string,
  { nodes, edges }: GraphSnapshot,
  positions: InteractionPositions,
  currentId: string | undefined,
): string | undefined {
  const direction = DIRECTIONS[key];
  if (direction === undefined) {
    return undefined;
  }
  const origin =
    currentId === undefined ? undefined : positions.nodes[currentId];
  if (origin === undefined || !nodes.some(({ id }) => id === currentId)) {
    const degrees = new Map<string, number>();
    for (const { source, target } of edges) {
      degrees.set(source, (degrees.get(source) ?? 0) + 1);
      degrees.set(target, (degrees.get(target) ?? 0) + 1);
    }
    return nodes
      .map(({ id }) => id)
      .sort((a, b) => (degrees.get(b) ?? 0) - (degrees.get(a) ?? 0))[0];
  }
  const neighbors = new Set(
    edges.flatMap(({ source, target }) =>
      source === currentId ? [target] : target === currentId ? [source] : [],
    ),
  );
  let best: string | undefined;
  let bestCost = Number.POSITIVE_INFINITY;
  for (const { id } of nodes) {
    const position = positions.nodes[id];
    if (id === currentId || position === undefined) {
      continue;
    }
    const dx = position.x - origin.x;
    const dy = position.y - origin.y;
    const forward = dx * direction[0] + dy * direction[1];
    const sideways = Math.abs(dx * direction[1]) + Math.abs(dy * direction[0]);
    if (forward <= 0 || sideways > forward * 1.5) {
      continue;
    }
    const cost = (forward + sideways * 2) * (neighbors.has(id) ? 0.5 : 1);
    if (cost < bestCost) {
      bestCost = cost;
      best = id;
    }
  }
  return best;
}
