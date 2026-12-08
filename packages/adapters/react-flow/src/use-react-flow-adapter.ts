import { useSyncExternalStore } from 'react';

import type {
  ReactFlowAdapter,
  ReactFlowElements,
  ReactFlowHandlers,
} from './create-react-flow-adapter.js';

/** Props para `<ReactFlow>`. El componente se actualiza cuando cambia lo dibujado. */
export function useReactFlowAdapter(
  adapter: ReactFlowAdapter,
): ReactFlowElements & ReactFlowHandlers {
  const { getSnapshot, subscribe } = adapter.elements;
  const elements = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return { ...adapter.handlers, ...elements };
}
