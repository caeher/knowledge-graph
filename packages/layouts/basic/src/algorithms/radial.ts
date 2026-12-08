import { compareIds } from '@caeher/knowledge-graph-contracts';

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

/** Saltos hasta la raíz; lo que no conecta con ella comparte el anillo exterior. */
export function radialDistances(
  input: LayoutComputeInput,
): Map<string, number> {
  const adjacency = undirectedAdjacency(input);
  const distances = new Map<string, number>();
  const root = resolveRootNodeId(input);
  if (root === undefined) {
    return distances;
  }
  distances.set(root, 0);
  const queue = [root];
  let farthest = 0;
  for (const current of queue) {
    farthest = distances.get(current)!;
    for (const neighbor of adjacency.get(current) ?? []) {
      if (adjacency.has(neighbor) && !distances.has(neighbor)) {
        distances.set(neighbor, farthest + 1);
        queue.push(neighbor);
      }
    }
  }
  for (const id of adjacency.keys()) {
    if (!distances.has(id)) {
      distances.set(id, farthest + 1);
    }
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
    const members = (byRing.get(distance) ?? []).sort(compareIds);
    if (distance === 0) {
      for (const id of members) {
        computed[id] = { x: 0, y: 0 };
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
