import { useRef, useSyncExternalStore } from 'react';
import {
  shallowEqual,
  type InteractionState,
  type SelectorEquals,
} from '@knowledge-graph/interaction-controller';

import { useInteractionController } from './use-controller.js';

function readSelected<T>(
  snapshot: InteractionState,
  selector: (state: InteractionState) => T,
  equals: SelectorEquals<T>,
  cache: { current: T | undefined },
): T {
  const next = selector(snapshot);
  const previous = cache.current;
  if (previous !== undefined && equals(previous, next)) {
    return previous;
  }
  cache.current = next;
  return next;
}

export function useInteractionSelector<T>(
  selector: (state: InteractionState) => T,
  equals: SelectorEquals<T> = shallowEqual,
): T {
  const controller = useInteractionController();
  const cache = useRef<T | undefined>(undefined);
  return useSyncExternalStore(
    (onStoreChange) => controller.select(selector, onStoreChange, equals),
    () => readSelected(controller.getSnapshot(), selector, equals, cache),
    () => readSelected(controller.getSnapshot(), selector, equals, cache),
  );
}
