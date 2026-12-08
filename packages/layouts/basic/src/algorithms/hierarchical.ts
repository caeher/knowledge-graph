import { compareIds } from '@caeher/knowledge-graph-contracts';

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

  // Pila explícita: una cadena larga desbordaría la recursión.
  for (const root of sortedNodeIds(input)) {
    if (color.get(root) !== 'white') {
      continue;
    }
    color.set(root, 'gray');
    const stack = [{ nodeId: root, next: 0 }];
    while (stack.length > 0) {
      const frame = stack.at(-1)!;
      const successor = successors.get(frame.nodeId)?.[frame.next];
      frame.next += 1;
      if (successor === undefined) {
        color.set(frame.nodeId, 'black');
        stack.pop();
        continue;
      }
      const successorColor = color.get(successor);
      // Volver a un nodo abierto cierra un ciclo: esa relación no ordena capas.
      if (successorColor === undefined || successorColor === 'gray') {
        continue;
      }
      kept.get(frame.nodeId)?.push(successor);
      if (successorColor === 'white') {
        color.set(successor, 'gray');
        stack.push({ nodeId: successor, next: 0 });
      }
    }
  }
  return kept;
}

/** Capa de cada nodo: un paso más que su predecesor más profundo. */
export function hierarchicalLayers(
  input: LayoutComputeInput,
): Map<string, number> {
  const successors = acyclicSuccessors(input);
  const layers = new Map(sortedNodeIds(input).map((id) => [id, 0]));
  const pending = new Map<string, number>();
  for (const targets of successors.values()) {
    for (const target of targets) {
      pending.set(target, (pending.get(target) ?? 0) + 1);
    }
  }
  const queue = [...layers.keys()].filter((id) => !pending.has(id));
  for (const nodeId of queue) {
    const layer = layers.get(nodeId)! + 1;
    for (const successor of successors.get(nodeId) ?? []) {
      layers.set(successor, Math.max(layers.get(successor)!, layer));
      const left = pending.get(successor)! - 1;
      pending.set(successor, left);
      if (left === 0) {
        queue.push(successor);
      }
    }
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
    const members = (byLayer.get(layer) ?? []).sort(compareIds);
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
