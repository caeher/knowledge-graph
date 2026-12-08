import { readable, type Readable } from 'svelte/store';
import {
  shallowEqual,
  type InteractionState,
  type SelectorEquals,
} from '@caeher/knowledge-graph-interaction-controller';

import { getInteractionController } from './context.js';

/** Solo mantiene una suscripción al controlador mientras alguien lo lee. */
export function interactionSelector<T>(
  selector: (state: InteractionState) => T,
  equals: SelectorEquals<T> = shallowEqual,
): Readable<T> {
  const controller = getInteractionController();
  return readable(selector(controller.getSnapshot()), (set) => {
    set(selector(controller.getSnapshot()));
    return controller.select(selector, set, equals);
  });
}
