import {
  DEFAULT_GRAPH_VIEW_STYLE,
  diffGraphViews,
  type GraphView,
} from '@caeher/knowledge-graph-graph-view';

import { changedEmphasis, EMPTY_HIGHLIGHT } from './emphasis.js';
import type {
  AdapterEventListener,
  AdapterHighlight,
  GraphAdapter,
  RenderBackend,
} from './types.js';

const EMPTY_VIEW: GraphView = {
  elements: { nodes: [], edges: [], communities: [] },
  positions: { nodes: {} },
  visuals: { nodes: {}, edges: {} },
  style: DEFAULT_GRAPH_VIEW_STYLE,
};

/**
 * Parte común de los adaptadores: calcula diferencias, reparte eventos y libera recursos.
 * Tras `dispose()` ninguna llamada tiene efecto, así que un desmontaje no puede dejar
 * actualizaciones pendientes.
 */
export function createGraphAdapter(backend: RenderBackend): GraphAdapter {
  const listeners = new Set<AdapterEventListener>();
  let disposed = false;
  let view: GraphView | undefined;
  let highlight: AdapterHighlight = EMPTY_HIGHLIGHT;
  const disconnect = backend.connect((event) => {
    if (!disposed) {
      for (const listener of [...listeners]) {
        listener(event);
      }
    }
  });

  return {
    name: backend.name,
    capabilities: backend.capabilities,
    get disposed() {
      return disposed;
    },
    get view() {
      return view;
    },
    update(next) {
      if (disposed || next === view) {
        return;
      }
      const diff = diffGraphViews(view ?? EMPTY_VIEW, next);
      const first = view === undefined;
      const changed =
        first ||
        Object.values(diff).some((ids: readonly string[]) => ids.length > 0);
      view = next;
      if (changed) {
        backend.apply(next, diff);
        // Los nodos recién creados aún no llevan su énfasis.
        const redrawn = new Set([
          ...diff.nodesAdded,
          ...diff.nodesUpdated,
          ...diff.nodesRestyled,
        ]);
        if (highlight !== EMPTY_HIGHLIGHT && redrawn.size > 0) {
          backend.highlight(highlight, redrawn);
        }
      }
    },
    highlight(partial) {
      if (disposed) {
        return;
      }
      const next = { ...highlight, ...partial };
      const changed = changedEmphasis(
        highlight,
        next,
        (view ?? EMPTY_VIEW).elements.nodes.map((node) => node.id),
      );
      highlight = next;
      if (changed.size > 0) {
        backend.highlight(next, changed);
      }
    },
    setViewport(viewport) {
      if (!disposed) {
        backend.setViewport?.(viewport);
      }
    },
    subscribe(listener) {
      if (!disposed) {
        listeners.add(listener);
      }
      return () => {
        listeners.delete(listener);
      };
    },
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      listeners.clear();
      disconnect();
      backend.dispose();
    },
  };
}
