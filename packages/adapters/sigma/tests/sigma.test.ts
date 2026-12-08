import {
  adapterFixture,
  ADAPTER_FIXTURE_POSITIONS,
  defineAdapterConformanceSuite,
} from '@caeher/knowledge-graph-adapter-core/testing';
import { viewToGraphology } from '@caeher/knowledge-graph-adapter-graphology';
import { createGraphView } from '@caeher/knowledge-graph-graph-view';
import { describe, expect, it, vi } from 'vitest';

import { createSigmaAdapter, edgeShapes } from '../src/index.js';
import { FakeSigma } from './fake-sigma.js';

vi.mock('sigma', async () => ({
  default: (await import('./fake-sigma.js')).FakeSigma,
}));
vi.mock('@sigma/edge-curve', () => ({
  default: class {},
  EdgeCurvedArrowProgram: class {},
}));

function createProbe() {
  const adapter = createSigmaAdapter(document.createElement('div'));
  const sigma = FakeSigma.last!;
  const { graph } = sigma;
  const drawn = (id: string) =>
    sigma.settings.nodeReducer(id, graph.getNodeAttributes(id));
  return {
    adapter,
    sigma,
    nodeIds: () => graph.nodes(),
    edges: () =>
      graph.mapEdges((id, _attributes, source, target) => ({
        id,
        source,
        target,
        directed: graph.isDirected(id),
      })),
    nodePosition: (id: string) => ({
      x: drawn(id)['x'] as number,
      y: -(drawn(id)['y'] as number),
    }),
    nodeLabel: (id: string) =>
      (graph.getNodeAttribute(id, 'label') as string | null) ?? undefined,
    isEmphasized: (id: string) => drawn(id)['highlighted'] === true,
    // Sigma conserva el nodo mientras Graphology no lo elimine.
    nodeHandle: (id: string) => graph.getNodeAttributes(id)['node'],
    clickNode: (node: string, additive: boolean) =>
      sigma.emit('clickNode', {
        node,
        event: { original: { ctrlKey: additive } },
      }),
    hoverNode: (node: string | null) =>
      node === null
        ? sigma.emit('leaveNode')
        : sigma.emit('enterNode', { node }),
    clickBackground: () => sigma.emit('clickStage'),
    dragNode(node: string, { x, y }: { x: number; y: number }) {
      const original = new Event('mousemove');
      sigma.emit('downNode', { node });
      sigma.captor.emit('mousemovebody', {
        ...sigma.graphToViewport({ x, y: -y }),
        preventSigmaDefault() {},
        original,
      });
      sigma.captor.emit('mouseup');
    },
    viewport() {
      const { x, y } = sigma.viewportToGraph({ x: 400, y: 300 });
      return { x, y: -y, zoom: 4 / sigma.camera.getState().ratio };
    },
    async moveViewport({ x, y, zoom }: { x: number; y: number; zoom: number }) {
      sigma.lookAt({ x, y: -y }, zoom);
      await new Promise((resolve) => setTimeout(resolve, 200));
    },
    listenerCount: () => sigma.listenerTotal(),
  };
}

defineAdapterConformanceSuite({ name: 'sigma', create: createProbe });

describe('sigma', () => {
  const view = createGraphView({
    snapshot: adapterFixture(),
    positions: ADAPTER_FIXTURE_POSITIONS,
  });

  it('separa las relaciones que unen los mismos nodos', () => {
    const graph = viewToGraphology(view);
    const shapes = edgeShapes(graph, graph.nodes());
    expect(shapes.get('bc')).toEqual({ type: 'line', curvature: 0 });
    const between = ['ab-1', 'ab-2', 'ba'].map((id) => {
      const { curvature } = shapes.get(id)!;
      // Se compara el lado en el que se dibuja, no el signo relativo al origen.
      return graph.source(id) === 'a' ? curvature : -curvature;
    });
    expect(new Set(between).size).toBe(3);
    expect(shapes.get('ab-1')!.type).toBe('curvedArrow');
  });

  it('una selección solo vuelve a pintar el nodo y sus relaciones', () => {
    const { adapter, sigma } = createProbe();
    adapter.update(view);
    const changed = vi.fn();
    for (const event of [
      'nodeAdded',
      'nodeDropped',
      'edgeAdded',
      'edgeDropped',
      'cleared',
    ] as const) {
      sigma.graph.on(event, changed);
    }
    adapter.highlight({ selected: new Set(['a']) });
    expect(changed).not.toHaveBeenCalled();
    expect(sigma.refreshes).toEqual([
      {
        partialGraph: {
          nodes: ['a'],
          edges: expect.arrayContaining(['ab-1', 'ab-2', 'ba']) as unknown,
        },
        skipIndexation: true,
      },
    ]);
    adapter.dispose();
    expect(sigma.killed).toBe(true);
  });

  it('un clic sin mover el nodo no cambia su posición', () => {
    const { adapter, sigma } = createProbe();
    adapter.update(view);
    const events: string[] = [];
    adapter.subscribe((event) => events.push(event.type));
    sigma.emit('downNode', { node: 'a' });
    sigma.captor.emit('mouseup');
    expect(events).toEqual([]);
    adapter.dispose();
  });
});
