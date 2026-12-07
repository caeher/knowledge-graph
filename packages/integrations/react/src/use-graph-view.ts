import { useRef, useSyncExternalStore } from 'react';
import { createGraphView, type GraphView } from '@knowledge-graph/graph-view';
import type { InteractionState } from '@knowledge-graph/interaction-controller';

import { useInteractionController } from './use-controller.js';

export function useGraphView(): GraphView {
  const controller = useInteractionController();
  const cache = useRef<
    { readonly state: InteractionState; readonly view: GraphView } | undefined
  >(undefined);

  const read = (): GraphView => {
    const state = controller.getSnapshot();
    const cached = cache.current;
    if (cached !== undefined && cached.state === state) {
      return cached.view;
    }
    const projection = controller.project();
    const view = createGraphView({
      snapshot: projection.snapshot,
      positions: projection.positions,
    });
    cache.current = { state, view };
    return view;
  };

  return useSyncExternalStore(
    (onStoreChange) => {
      return controller.subscribe(onStoreChange);
    },
    read,
    read,
  );
}
