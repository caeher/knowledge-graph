import {
  adapterFixture,
  ADAPTER_FIXTURE_POSITIONS,
  defineAdapterConformanceSuite,
  type AdapterProbe,
} from '@knowledge-graph/adapter-core/testing';
import { createGraphView } from '@knowledge-graph/graph-view';
import { describe, expect, it, vi } from 'vitest';

import {
  createForceGraph2DAdapter,
  createForceGraph3DAdapter,
  type ForceGraph2DHandlers,
  type ForceGraphAdapter,
  type ForceGraphNode,
} from '../src/index.js';

const endpoint = (value: string | ForceGraphNode): string =>
  typeof value === 'string' ? value : value.id;

/** Hace de componente: resuelve los extremos, mueve la cámara y llama a las props. */
function createProbe(adapter: ForceGraphAdapter): AdapterProbe {
  const { drawing, handlers } = adapter;
  const flat = handlers as ForceGraph2DHandlers;
  const camera = { x: 0, y: 0, k: 1 };
  let notifications = 0;
  const unsubscribe = drawing.subscribe(() => {
    notifications += 1;
    const { nodes, links } = drawing.getSnapshot().graphData;
    const byId = new Map(nodes.map((node) => [node.id, node]));
    for (const link of links) {
      link.source = byId.get(endpoint(link.source))!;
      link.target = byId.get(endpoint(link.target))!;
    }
  });
  handlers.ref.current = {
    zoomToFit() {},
    zoom(k: number) {
      camera.k = k;
      flat.onZoomEnd(camera);
    },
    centerAt(x: number, y: number) {
      Object.assign(camera, { x, y });
      flat.onZoomEnd(camera);
    },
  };
  const node = (id: string): ForceGraphNode =>
    drawing.getSnapshot().graphData.nodes.find((item) => item.id === id)!;
  return {
    adapter,
    nodeIds: () => drawing.getSnapshot().graphData.nodes.map(({ id }) => id),
    edges: () =>
      drawing.getSnapshot().graphData.links.map((link) => ({
        id: link.id,
        source: endpoint(link.source),
        target: endpoint(link.target),
        directed: handlers.linkDirectionalArrowLength(link) > 0,
      })),
    nodePosition: (id) => ({ x: node(id).fx!, y: node(id).fy! }),
    nodeLabel: (id) => node(id).label,
    isEmphasized: (id) =>
      drawing.getSnapshot().nodeColor(node(id)) !== node(id).color,
    nodeHandle: node,
    clickNode: (id, additive) => {
      handlers.onNodeClick(
        node(id),
        new MouseEvent('click', { ctrlKey: additive }),
      );
    },
    hoverNode: (id) => {
      handlers.onNodeHover(id === null ? null : node(id));
    },
    clickBackground: () => {
      handlers.onBackgroundClick();
    },
    dragNode(id, { x, y }) {
      Object.assign(node(id), { x, y, fx: x, fy: y });
      handlers.onNodeDragEnd(node(id));
    },
    viewport: () => ({ x: camera.x, y: camera.y, zoom: camera.k }),
    moveViewport({ x, y, zoom }) {
      Object.assign(camera, { x, y, k: zoom });
      flat.onZoomEnd(camera);
    },
    // El adaptador suelta el componente aunque siga montado.
    listenerCount: () => (handlers.ref.current === null ? 0 : 1),
    cleanup() {
      unsubscribe();
      expect(notifications).toBeGreaterThan(0);
    },
  };
}

defineAdapterConformanceSuite({
  name: 'force-graph 2D',
  create: () => createProbe(createForceGraph2DAdapter()),
});
defineAdapterConformanceSuite({
  name: 'force-graph 3D',
  create: () => createProbe(createForceGraph3DAdapter()),
});

describe('force-graph', () => {
  const snapshot = adapterFixture();
  const view = createGraphView({
    snapshot,
    positions: {
      nodes: { ...ADAPTER_FIXTURE_POSITIONS.nodes, a: { x: 1, y: 2, z: 3 } },
    },
  });
  const find = (adapter: ForceGraphAdapter, id: string) =>
    adapter.drawing
      .getSnapshot()
      .graphData.nodes.find((node) => node.id === id)!;

  it('en 3D conserva la profundidad y deja en un plano lo que no la tiene', () => {
    const adapter = createForceGraph3DAdapter();
    adapter.update(view);
    expect(find(adapter, 'a')).toMatchObject({ fx: 1, fy: 2, fz: 3 });
    expect(find(adapter, 'b')).toMatchObject({ fx: 100, fy: 0, fz: 0 });
    const listener = vi.fn();
    adapter.subscribe(listener);
    adapter.handlers.onNodeDragEnd(find(adapter, 'a'));
    expect(listener).toHaveBeenCalledWith({
      type: 'node-drag-end',
      nodeId: 'a',
      position: { x: 1, y: 2, z: 3 },
    });
  });

  it('con simulación no fija los nodos hasta que se mueven', () => {
    const adapter = createForceGraph2DAdapter({ layout: 'simulation' });
    adapter.update(createGraphView({ snapshot }));
    expect(adapter.handlers.cooldownTicks).toBeUndefined();
    expect(find(adapter, 'a').fx).toBeUndefined();
    Object.assign(find(adapter, 'a'), { x: 10, y: 11 });
    expect(adapter.getPositions().nodes['a']).toEqual({ x: 10, y: 11 });

    adapter.update(
      createGraphView({
        snapshot,
        positions: { nodes: { a: { x: 4, y: 5 } } },
      }),
    );
    expect(find(adapter, 'a')).toMatchObject({ fx: 4, fy: 5 });
    expect(find(adapter, 'b').fx).toBeUndefined();
  });

  it('seleccionar no entrega otro grafo a la biblioteca', () => {
    const adapter = createForceGraph2DAdapter();
    adapter.update(view);
    const before = adapter.drawing.getSnapshot();
    adapter.highlight({ selected: new Set(['a']) });
    const after = adapter.drawing.getSnapshot();
    expect(after.graphData).toBe(before.graphData);
    expect(after.nodeColor).not.toBe(before.nodeColor);
  });

  it('no interpreta como HTML el nombre de un nodo', () => {
    const adapter = createForceGraph2DAdapter();
    adapter.update(view);
    const html = adapter.handlers.nodeLabel({
      ...find(adapter, 'a'),
      label: '<img src=x onerror=alert(1)>',
    });
    expect(html).not.toContain('<');
  });
});
