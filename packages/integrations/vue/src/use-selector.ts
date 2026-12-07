import { computed, onUnmounted, shallowRef } from 'vue';
import type { ComputedRef } from 'vue';
import {
  shallowEqual,
  type InteractionState,
  type SelectorEquals,
} from '@knowledge-graph/interaction-controller';

import { useInteractionController } from './use-controller.js';

export function useInteractionSelector<T>(
  selector: (state: InteractionState) => T,
  equals: SelectorEquals<T> = shallowEqual,
): ComputedRef<T> {
  const controller = useInteractionController();
  const selected = shallowRef(selector(controller.getSnapshot()));
  const stop = controller.select(
    selector,
    (value) => {
      selected.value = value;
    },
    equals,
  );
  onUnmounted(stop);
  return computed(() => selected.value);
}
