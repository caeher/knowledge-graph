import { assembleLayout } from '../assemble.js';
import type {
  GraphLayout,
  LayoutComputeInput,
  LayoutDirection,
  LayoutPosition,
} from '../layout-types.js';
import { movableNodeIds, sortedNodeIds } from '../positions.js';
import { directedAdjacency, layersToJson } from './graph-walk.js';

type NodeColor = 'white' | 'gray' | 'black';

function acyclicSuccessors(input: LayoutComputeInput): Map<string, string[]> {
  const { successors } = directedAdjacency(input);
  const color = new Map<string, NodeColor>();
  const kept = new Map<string, string[]>();
  for (const id of sortedNodeIds(input)) {
    color.set(id, 'white');
    kept.set(id, []);
  }

  const visit = (nodeId: string): void => {
    color.set(nodeId, 'gray');
    for (const successor of successors.get(nodeId) ?? []) {
      const successorColor = color.get(successor) ?? 'white';
      switch (successorColor) {
        case 'gray':
          break;
        case 'white':
          kept.get(nodeId)?.push(successor);
          visit(successor);
          break;
        case 'black':
          kept.get(nodeId)?.push(successor);
          break;
        default: {
          const _exhaustive: never = successorColor;
          throw new Error(`Unhandled DFS color: ${String(_exhaustive)}`);
        }
      }
    }
    color.set(nodeId, 'black');
  };

  for (const id of sortedNodeIds(input)) {
    if (color.get(id) === 'white') {
      visit(id);
    }
  }
  for (const [id, list] of kept) {
    list.sort((left, right) => left.localeCompare(right));
    kept.set(id, list);
  }
  return kept;
}

export function hierarchicalLayers(
  input: LayoutComputeInput,
): Map<string, number> {
  const ids = sortedNodeIds(input);
  const successors = acyclicSuccessors(input);
  const indegree = new Map<string, number>();
  const predecessors = new Map<string, string[]>();
  for (const id of ids) {
    indegree.set(id, 0);
    predecessors.set(id, []);
  }
  for (const [source, targets] of successors) {
    for (const target of targets) {
      indegree.set(target, (indegree.get(target) ?? 0) + 1);
      predecessors.get(target)?.push(source);
    }
  }
  for (const [id, list] of predecessors) {
    list.sort((left, right) => left.localeCompare(right));
    predecessors.set(id, list);
  }

  const queue = ids.filter((id) => (indegree.get(id) ?? 0) === 0);
  const order: string[] = [];
  while (queue.length > 0) {
    const nodeId = queue.shift();
    if (nodeId === undefined) {
      break;
    }
    order.push(nodeId);
    for (const successor of successors.get(nodeId) ?? []) {
      const next = (indegree.get(successor) ?? 1) - 1;
      indegree.set(successor, next);
      if (next === 0) {
        queue.push(successor);
        queue.sort((left, right) => left.localeCompare(right));
      }
    }
  }
  for (const id of ids) {
    if (!order.includes(id)) {
      order.push(id);
    }
  }

  const layers = new Map<string, number>();
  for (const id of ids) {
    layers.set(id, 0);
  }
  for (const nodeId of order) {
    let layer = 0;
    for (const predecessor of predecessors.get(nodeId) ?? []) {
      layer = Math.max(layer, (layers.get(predecessor) ?? 0) + 1);
    }
    layers.set(nodeId, layer);
  }
  return layers;
}

function placeOnLayer(
  direction: LayoutDirection,
  layer: number,
  index: number,
  layerGap: number,
  nodeGap: number,
): LayoutPosition {
  switch (direction) {
    case 'tb':
      return { x: index * nodeGap, y: layer * layerGap };
    case 'lr':
      return { x: layer * layerGap, y: index * nodeGap };
    default: {
      const _exhaustive: never = direction;
      throw new Error(`Unhandled layout direction: ${String(_exhaustive)}`);
    }
  }
}

export function hierarchicalLayout(
  input: LayoutComputeInput,
  layers = hierarchicalLayers(input),
): GraphLayout {
  const direction: LayoutDirection = input.options?.direction ?? 'tb';
  const layerGap = input.options?.layerGap ?? 100;
  const nodeGap = input.options?.nodeGap ?? 80;
  const movable = new Set(movableNodeIds(input));
  const byLayer = new Map<number, string[]>();
  for (const [id, layer] of layers) {
    if (!movable.has(id)) {
      continue;
    }
    const members = byLayer.get(layer) ?? [];
    members.push(id);
    byLayer.set(layer, members);
  }
  const computed: { [nodeId: string]: LayoutPosition } = {};
  const layerIndexes = [...byLayer.keys()].sort((left, right) => left - right);
  for (const layer of layerIndexes) {
    const members = (byLayer.get(layer) ?? []).sort((left, right) =>
      left.localeCompare(right),
    );
    for (let index = 0; index < members.length; index += 1) {
      const nodeId = members[index];
      if (nodeId === undefined) {
        continue;
      }
      computed[nodeId] = placeOnLayer(
        direction,
        layer,
        index,
        layerGap,
        nodeGap,
      );
    }
  }
  return assembleLayout('hierarchical', input, computed, {
    direction,
    layerGap,
    nodeGap,
    layers: layersToJson(layers),
  });
}
