import { readable, type Readable } from 'svelte/store';
import {
  createGraphView,
  type GraphView,
} from '@caeher/knowledge-graph-graph-view';

import { getInteractionController } from './context.js';

export function graphView(): Readable<GraphView> {
  const controller = getInteractionController();
  let projection = controller.project();
  const read = (): GraphView =>
    createGraphView({
      snapshot: projection.snapshot,
      positions: projection.positions,
    });
  return readable(read(), (set) => {
    // Un store de Svelte notifica siempre que recibe un objeto.
    const update = (): void => {
      const next = controller.project();
      if (next !== projection) {
        projection = next;
        set(read());
      }
    };
    update();
    return controller.subscribe(update);
  });
}
