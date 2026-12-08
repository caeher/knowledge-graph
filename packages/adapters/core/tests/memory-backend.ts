import {
  nodeEmphasis,
  nodePosition,
  createGraphAdapter,
  type AdapterEvent,
  type AdapterHighlight,
  type AdapterViewport,
  type RenderBackend,
} from '../src/index.js';
import type { AdapterProbe, DrawnEdge } from '../src/testing/index.js';

interface DrawnNode {
  x: number;
  y: number;
  label: string | undefined;
  emphasized: boolean;
}

/** Backend que dibuja en mapas: prueba la base común y la propia suite. */
export function createMemoryProbe(): AdapterProbe {
  const nodes = new Map<string, DrawnNode>();
  const edges = new Map<string, DrawnEdge>();
  let emit: ((event: AdapterEvent) => void) | undefined;
  let viewport: AdapterViewport = { x: 0, y: 0, zoom: 1 };
  const backend: RenderBackend = {
    name: 'memory',
    capabilities: ['2d', 'viewport', 'node-drag'],
    apply(view, diff) {
      for (const id of [...diff.edgesRemoved, ...diff.edgesUpdated]) {
        edges.delete(id);
      }
      for (const id of diff.nodesRemoved) {
        nodes.delete(id);
      }
      const write = (id: string): void => {
        const { x, y } = nodePosition(view, id);
        const node = nodes.get(id) ?? {
          x,
          y,
          label: undefined,
          emphasized: false,
        };
        Object.assign(node, { x, y, label: view.visuals.nodes[id]?.label });
        nodes.set(id, node);
      };
      for (const id of [
        ...diff.nodesAdded,
        ...diff.nodesUpdated,
        ...diff.nodesMoved,
        ...diff.nodesRestyled,
      ]) {
        write(id);
      }
      for (const { id, source, target, directed } of view.elements.edges) {
        edges.set(id, { id, source, target, directed });
      }
    },
    highlight(highlight: AdapterHighlight, changed) {
      for (const id of changed) {
        const node = nodes.get(id);
        if (node !== undefined) {
          node.emphasized = nodeEmphasis(highlight, id) === 'selected';
        }
      }
    },
    setViewport(next) {
      viewport = next;
    },
    connect(listener) {
      emit = listener;
      return () => {
        emit = undefined;
      };
    },
    dispose() {
      nodes.clear();
      edges.clear();
    },
  };
  return {
    adapter: createGraphAdapter(backend),
    nodeIds: () => [...nodes.keys()],
    edges: () => [...edges.values()],
    nodePosition: (id) => nodes.get(id)!,
    nodeLabel: (id) => nodes.get(id)!.label,
    isEmphasized: (id) => nodes.get(id)!.emphasized,
    nodeHandle: (id) => nodes.get(id),
    clickNode: (nodeId, additive) =>
      emit?.({ type: 'node-click', nodeId, additive }),
    hoverNode: (nodeId) => emit?.({ type: 'node-hover', nodeId }),
    clickBackground: () => emit?.({ type: 'background-click' }),
    dragNode: (nodeId, position) =>
      emit?.({ type: 'node-drag-end', nodeId, position }),
    viewport: () => viewport,
    moveViewport(next) {
      viewport = next;
      emit?.({ type: 'viewport-change', viewport: next });
    },
    listenerCount: () => (emit === undefined ? 0 : 1),
  };
}
