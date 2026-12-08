import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import {
  shallowEqual,
  type InteractionState,
  type SelectorEquals,
} from '@caeher/knowledge-graph-interaction-controller';

import { useInteractionController } from './use-controller.js';

/**
 * El valor se recuerda por render y no en una ref compartida: en modo
 * concurrente un render descartado no debe alterar lo que ya está en pantalla.
 */
export function useInteractionSelector<T>(
  selector: (state: InteractionState) => T,
  equals: SelectorEquals<T> = shallowEqual,
): T {
  const controller = useInteractionController();
  const committed = useRef<{ readonly value: T } | undefined>(undefined);
  const read = useMemo(() => {
    let last:
      { readonly state: InteractionState; readonly value: T } | undefined;
    return (): T => {
      const state = controller.getSnapshot();
      if (last?.state === state) {
        return last.value;
      }
      const next = selector(state);
      const previous = last ?? committed.current;
      const value =
        previous !== undefined && equals(previous.value, next)
          ? previous.value
          : next;
      last = { state, value };
      return value;
    };
  }, [controller, selector, equals]);
  const value = useSyncExternalStore(controller.subscribe, read, read);
  useEffect(() => {
    committed.current = { value };
  }, [value]);
  return value;
}
