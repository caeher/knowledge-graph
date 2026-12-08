'use client';

import type {
  InteractionController,
  InteractionState,
} from '@caeher/knowledge-graph-interaction-controller';
import { useCallback, useSyncExternalStore } from 'react';

/** Lee un campo del controlador y vuelve a dibujar solo cuando cambia. */
export function useInteraction<T>(
  controller: InteractionController,
  selector: (state: InteractionState) => T,
): T {
  const subscribe = useCallback(
    (listener: () => void) => controller.subscribe(listener),
    [controller],
  );
  const read = () => selector(controller.getSnapshot());
  return useSyncExternalStore(subscribe, read, read);
}
