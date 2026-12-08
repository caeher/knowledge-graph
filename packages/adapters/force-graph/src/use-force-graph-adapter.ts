import { useSyncExternalStore } from 'react';

import type {
  ForceGraphAdapter,
  ForceGraphDrawing,
  ForceGraphHandlers,
} from './types.js';

/** Props para `ForceGraph2D` o `ForceGraph3D`, según el adaptador. */
export function useForceGraphAdapter<THandlers extends ForceGraphHandlers>(
  adapter: ForceGraphAdapter<THandlers>,
): THandlers & ForceGraphDrawing {
  const { getSnapshot, subscribe } = adapter.drawing;
  const drawing = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return { ...adapter.handlers, ...drawing };
}
