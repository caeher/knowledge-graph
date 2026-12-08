import { computed, shallowRef } from 'vue';
import type { ComputedRef, ShallowRef } from 'vue';
import {
  shallowEqual,
  type InteractionState,
  type SelectorEquals,
} from '@caeher/knowledge-graph-interaction-controller';

import { useInteractionController } from './use-controller.js';
import { whileMounted } from './while-mounted.js';

export function useInteractionSelector<T>(
  selector: (state: InteractionState) => T,
  equals: SelectorEquals<T> = shallowEqual,
): ComputedRef<T> {
  const controller = useInteractionController();
  const selected = shallowRef(
    selector(controller.getSnapshot()),
  ) as ShallowRef<T>;
  const update = (value: T): void => {
    if (!equals(selected.value, value)) {
      selected.value = value;
    }
  };
  whileMounted(() => {
    update(selector(controller.getSnapshot()));
    return controller.select(selector, update, equals);
  });
  return computed(() => selected.value);
}
