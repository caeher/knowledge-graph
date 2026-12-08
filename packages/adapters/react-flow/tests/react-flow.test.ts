import {
  adapterFixture,
  ADAPTER_FIXTURE_POSITIONS,
  defineAdapterConformanceSuite,
  type AdapterProbe,
} from '@caeher/knowledge-graph-adapter-core/testing';
import { createGraphView } from '@caeher/knowledge-graph-graph-view';
import { ReactFlow, type ReactFlowInstance } from '@xyflow/react';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

import {
  createReactFlowAdapter,
  useReactFlowAdapter,
  type ReactFlowAdapter,
  type ReactFlowEdge,
  type ReactFlowHandlers,
  type ReactFlowNode,
} from '../src/index.js';

type Changes = Parameters<ReactFlowHandlers['onNodesChange']>[0];

const SIZE = { clientWidth: 800, clientHeight: 600 };

/** Usa las mismas props que recibiría `<ReactFlow>`. */
function createProbe(): AdapterProbe {
  const adapter = createReactFlowAdapter();
  const { handlers, elements } = adapter;
  let viewport = { x: 0, y: 0, zoom: 1 };
  handlers.ref(SIZE as HTMLDivElement);
  handlers.onInit({
    fitView: () => Promise.resolve(true),
    setViewport(next: typeof viewport) {
      viewport = next;
      handlers.onMoveEnd(null, next);
      return Promise.resolve(true);
    },
  } as unknown as ReactFlowInstance<ReactFlowNode, ReactFlowEdge>);
  let notifications = 0;
  elements.subscribe(() => {
    notifications += 1;
  });
  const node = (id: string): ReactFlowNode =>
    elements.getSnapshot().nodes.find((item) => item.id === id)!;
  const change = (id: string, position: { x: number; y: number }): void => {
    handlers.onNodesChange([
      { id, type: 'position', position, dragging: true },
    ] as unknown as Changes);
  };
  const mouse = (init: MouseEventInit = {}) =>
    new MouseEvent('click', init) as never;
  return {
    adapter,
    nodeIds: () => elements.getSnapshot().nodes.map((item) => item.id),
    edges: () =>
      elements.getSnapshot().edges.map(({ id, source, target, markerEnd }) => ({
        id,
        source,
        target,
        directed: markerEnd !== undefined,
      })),
    nodePosition: (id) => node(id).position,
    nodeLabel: (id) => node(id).data.label || undefined,
    isEmphasized: (id) => node(id).selected === true,
    // Los objetos son inmutables; React conserva el elemento mientras no cambie el id.
    nodeHandle: (id) => node(id).id,
    clickNode: (id, additive) => {
      handlers.onNodeClick(mouse({ ctrlKey: additive }), node(id));
    },
    hoverNode: (id) => {
      if (id === null) {
        handlers.onNodeMouseLeave(mouse(), node('a'));
      } else {
        handlers.onNodeMouseEnter(mouse(), node(id));
      }
    },
    clickBackground: () => {
      handlers.onPaneClick(mouse());
    },
    dragNode(id, position) {
      change(id, { x: position.x, y: position.y });
      handlers.onNodeDragStop(mouse(), node(id), [node(id)]);
    },
    viewport: () => ({
      x: (400 - viewport.x) / viewport.zoom,
      y: (300 - viewport.y) / viewport.zoom,
      zoom: viewport.zoom,
    }),
    moveViewport({ x, y, zoom }) {
      viewport = { x: 400 - x * zoom, y: 300 - y * zoom, zoom };
      handlers.onMoveEnd(mouse(), viewport);
    },
    // Cuenta los canales que todavía responden.
    listenerCount() {
      const before = notifications;
      change('a', { x: 0, y: 0 });
      return notifications - before;
    },
  };
}

defineAdapterConformanceSuite({ name: 'react-flow', create: createProbe });

describe('react-flow', () => {
  const view = createGraphView({
    snapshot: adapterFixture(),
    positions: ADAPTER_FIXTURE_POSITIONS,
  });

  it('seleccionar solo sustituye el nodo afectado', () => {
    const adapter = createReactFlowAdapter();
    adapter.update(view);
    const before = adapter.elements.getSnapshot();
    adapter.highlight({ selected: new Set(['a']) });
    const after = adapter.elements.getSnapshot();
    const changed = after.nodes.filter(
      (node, index) => node !== before.nodes[index],
    );
    expect(changed.map((node) => node.id)).toEqual(['a']);
    expect(after.edges.every((edge, i) => edge === before.edges[i])).toBe(true);
  });

  it('conserva las medidas al mover y la profundidad al arrastrar', () => {
    const adapter = createReactFlowAdapter();
    const positions = {
      nodes: { ...ADAPTER_FIXTURE_POSITIONS.nodes, a: { x: 0, y: 0, z: 7 } },
    };
    adapter.update(createGraphView({ snapshot: adapterFixture(), positions }));
    adapter.handlers.onNodesChange([
      { id: 'a', type: 'dimensions', dimensions: { width: 50, height: 20 } },
    ] as unknown as Changes);
    adapter.update(view);
    const node = adapter.elements
      .getSnapshot()
      .nodes.find((item) => item.id === 'a')!;
    expect(node.measured).toEqual({ width: 50, height: 20 });

    adapter.update(createGraphView({ snapshot: adapterFixture(), positions }));
    const listener = vi.fn();
    adapter.subscribe(listener);
    adapter.handlers.onNodeDragStop(new MouseEvent('mouseup'), node, [node]);
    expect(listener).toHaveBeenCalledWith({
      type: 'node-drag-end',
      nodeId: 'a',
      position: { x: 0, y: 0, z: 7 },
    });
  });

  it('se dibuja con el componente de React Flow', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const adapter = createReactFlowAdapter();
    adapter.update(view);
    const Graph = (props: { adapter: ReactFlowAdapter }) =>
      createElement(
        ReactFlow<ReactFlowNode, ReactFlowEdge>,
        useReactFlowAdapter(props.adapter),
      );
    await act(async () => {
      root.render(createElement(Graph, { adapter }));
      await Promise.resolve();
    });
    expect(container.querySelectorAll('.react-flow__node')).toHaveLength(4);
    act(() => {
      adapter.highlight({ selected: new Set(['a']) });
    });
    expect(container.querySelectorAll('.kg-selected')).toHaveLength(1);
    act(() => {
      root.unmount();
    });
    adapter.dispose();
    container.remove();
    vi.unstubAllGlobals();
  });
});
