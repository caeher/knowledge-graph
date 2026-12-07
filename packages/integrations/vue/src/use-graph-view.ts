import { computed, onUnmounted, shallowRef } from 'vue';
import type { ComputedRef } from 'vue';
import { createGraphView, type GraphView } from '@knowledge-graph/graph-view';

import { useInteractionController } from './use-controller.js';

export function useGraphView(): ComputedRef<GraphView> {
  const controller = useInteractionController();
  const initial = controller.project();
  const view = shallowRef(
    createGraphView({
      snapshot: initial.snapshot,
      positions: initial.positions,
    }),
  );
  const stop = controller.subscribe((state) => {
    void state;
    const projection = controller.project();
    view.value = createGraphView({
      snapshot: projection.snapshot,
      positions: projection.positions,
    });
  });
  onUnmounted(stop);
  return computed(() => view.value);
}
