import { assembleLayout } from '../assemble.js';
import type {
  GraphLayout,
  LayoutComputeInput,
  LayoutPosition,
} from '../layout-types.js';
import { movableNodeIds } from '../positions.js';

export function gridLayout(input: LayoutComputeInput): GraphLayout {
  const movable = movableNodeIds(input);
  const spacing = input.options?.spacing ?? 80;
  const columns = Math.max(1, Math.ceil(Math.sqrt(movable.length)));
  const computed: { [nodeId: string]: LayoutPosition } = {};
  for (let index = 0; index < movable.length; index += 1) {
    const nodeId = movable[index];
    if (nodeId === undefined) {
      continue;
    }
    const column = index % columns;
    const row = Math.floor(index / columns);
    computed[nodeId] = { x: column * spacing, y: row * spacing };
  }
  return assembleLayout('grid', input, computed, { spacing, columns });
}
