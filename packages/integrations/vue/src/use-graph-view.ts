import { computed, shallowRef } from 'vue';
import type { ComputedRef } from 'vue';
import {
  createGraphView,
  type GraphView,
} from '@caeher/knowledge-graph-graph-view';

import { useInteractionController } from './use-controller.js';
import { whileMounted } from './while-mounted.js';

export function useGraphView(): ComputedRef<GraphView> {
  const controller = useInteractionController();
  const projection = shallowRef(controller.project());
  const update = (): void => {
    projection.value = controller.project();
  };
  whileMounted(() => {
    update();
    return controller.subscribe(update);
  });
  return computed(() =>
    createGraphView({
      snapshot: projection.value.snapshot,
      positions: projection.value.positions,
    }),
  );
}
