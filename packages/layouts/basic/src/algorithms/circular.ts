import { assembleLayout } from '../assemble.js';
import type {
  GraphLayout,
  LayoutComputeInput,
  LayoutPosition,
} from '../layout-types.js';
import { movableNodeIds } from '../positions.js';

const TWO_PI = Math.PI * 2;

export function circularLayout(input: LayoutComputeInput): GraphLayout {
  const movable = movableNodeIds(input);
  const radius = input.options?.radius ?? Math.max(80, movable.length * 24);
  const computed: { [nodeId: string]: LayoutPosition } = {};
  if (movable.length === 1) {
    const only = movable[0];
    if (only !== undefined) {
      computed[only] = { x: 0, y: 0 };
    }
  } else {
    for (let index = 0; index < movable.length; index += 1) {
      const nodeId = movable[index];
      if (nodeId === undefined) {
        continue;
      }
      const angle = -Math.PI / 2 + (TWO_PI * index) / movable.length;
      computed[nodeId] = {
        x: radius * Math.cos(angle),
        y: radius * Math.sin(angle),
      };
    }
  }
  return assembleLayout('circular', input, computed, { radius });
}
