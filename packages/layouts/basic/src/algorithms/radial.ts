import { assembleLayout } from '../assemble.js';
import type {
  GraphLayout,
  LayoutComputeInput,
  LayoutPosition,
} from '../layout-types.js';
import { movableNodeIds, sortedNodeIds } from '../positions.js';
import { layersToJson, undirectedAdjacency } from './graph-walk.js';

const TWO_PI = Math.PI * 2;

export function resolveRootNodeId(
  input: LayoutComputeInput,
): string | undefined {
  const requested = input.options?.rootNodeId;
  const ids = sortedNodeIds(input);
  if (requested !== undefined && ids.includes(requested)) {
    return requested;
  }
  return ids[0];
}

export function radialDistances(
  input: LayoutComputeInput,
): Map<string, number> {
  const adjacency = undirectedAdjacency(input);
  const distances = new Map<string, number>();
  const remaining = new Set(sortedNodeIds(input));
  let nextOrigin = resolveRootNodeId(input);
  let ringOffset = 0;
  while (nextOrigin !== undefined) {
    const queue: string[] = [nextOrigin];
    distances.set(nextOrigin, ringOffset);
    remaining.delete(nextOrigin);
    let head = 0;
    while (head < queue.length) {
      const current = queue[head];
      head += 1;
      if (current === undefined) {
        continue;
      }
      const depth = distances.get(current) ?? ringOffset;
      for (const neighbor of adjacency.get(current) ?? []) {
        if (!remaining.has(neighbor)) {
          continue;
        }
        remaining.delete(neighbor);
        distances.set(neighbor, depth + 1);
        queue.push(neighbor);
      }
    }
    let maxDistance = ringOffset;
    for (const distance of distances.values()) {
      if (distance > maxDistance) {
        maxDistance = distance;
      }
    }
    ringOffset = maxDistance + 1;
    nextOrigin = [...remaining].sort((left, right) =>
      left.localeCompare(right),
    )[0];
  }
  return distances;
}

export function radialLayout(
  input: LayoutComputeInput,
  distances = radialDistances(input),
): GraphLayout {
  const ringRadius = input.options?.radius ?? 80;
  const movable = new Set(movableNodeIds(input));
  const byRing = new Map<number, string[]>();
  for (const [id, distance] of distances) {
    if (!movable.has(id)) {
      continue;
    }
    const ring = byRing.get(distance) ?? [];
    ring.push(id);
    byRing.set(distance, ring);
  }
  const computed: { [nodeId: string]: LayoutPosition } = {};
  const rings = [...byRing.keys()].sort((left, right) => left - right);
  for (const distance of rings) {
    const members = (byRing.get(distance) ?? []).sort((left, right) =>
      left.localeCompare(right),
    );
    if (distance === 0) {
      const origin = members[0];
      if (origin !== undefined) {
        computed[origin] = { x: 0, y: 0 };
      }
      for (let index = 1; index < members.length; index += 1) {
        const nodeId = members[index];
        if (nodeId === undefined) {
          continue;
        }
        const angle =
          -Math.PI / 2 + (TWO_PI * index) / Math.max(members.length, 1);
        computed[nodeId] = {
          x: ringRadius * Math.cos(angle),
          y: ringRadius * Math.sin(angle),
        };
      }
      continue;
    }
    const radius = ringRadius * distance;
    for (let index = 0; index < members.length; index += 1) {
      const nodeId = members[index];
      if (nodeId === undefined) {
        continue;
      }
      const angle =
        -Math.PI / 2 + (TWO_PI * index) / Math.max(members.length, 1);
      computed[nodeId] = {
        x: radius * Math.cos(angle),
        y: radius * Math.sin(angle),
      };
    }
  }
  return assembleLayout('radial', input, computed, {
    radius: ringRadius,
    rootNodeId: resolveRootNodeId(input) ?? '',
    rings: layersToJson(distances),
  });
}
