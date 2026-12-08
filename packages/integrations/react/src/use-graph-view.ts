import { useMemo, useSyncExternalStore } from 'react';
import {
  createGraphView,
  type GraphView,
} from '@caeher/knowledge-graph-graph-view';

import { useInteractionController } from './use-controller.js';

export function useGraphView(): GraphView {
  const controller = useInteractionController();
  const projection = useSyncExternalStore(
    controller.subscribe,
    controller.project,
    controller.project,
  );
  return useMemo(
    () =>
      createGraphView({
        snapshot: projection.snapshot,
        positions: projection.positions,
      }),
    [projection],
  );
}
