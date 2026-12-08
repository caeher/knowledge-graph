import {
  adapterFixture,
  ADAPTER_FIXTURE_POSITIONS,
  defineAdapterConformanceSuite,
  type AdapterProbe,
} from '@caeher/knowledge-graph-adapter-core/testing';
import { createGraphView } from '@caeher/knowledge-graph-graph-view';
import { select } from 'd3-selection';
import { describe, expect, it, vi } from 'vitest';

import {
  createD3Adapter,
  type D3Adapter,
  type D3GraphData,
  type D3GraphNode,
} from '../src/index.js';

const SVG = 'http://www.w3.org/2000/svg';

/** Cuenta los listeners que D3 deja en el documento. */
function countListeners() {
  let count = 0;
  const add = vi
    .spyOn(Element.prototype, 'addEventListener')
    .mockImplementation(function (this: Element, ...args) {
      count += 1;
      EventTarget.prototype.addEventListener.apply(
        this,
        args as Parameters<EventTarget['addEventListener']>,
      );
    });
  const remove = vi
    .spyOn(Element.prototype, 'removeEventListener')
    .mockImplementation(function (this: Element, ...args) {
      count -= 1;
      EventTarget.prototype.removeEventListener.apply(
        this,
        args as Parameters<EventTarget['removeEventListener']>,
      );
    });
  return {
    count: () => count,
    restore: () => {
      add.mockRestore();
      remove.mockRestore();
    },
  };
}

const mouse = (type: string, init: MouseEventInit = {}): MouseEvent => {
  // jsdom no reconoce como Window el proxy global del entorno de Vitest.
  const event = new MouseEvent(type, { bubbles: true, ...init, view: null });
  Object.defineProperty(event, 'view', { value: init.view ?? window });
  return event;
};

function createSvgProbe(): AdapterProbe {
  const listeners = countListeners();
  const svg = document.createElementNS(SVG, 'svg');
  document.body.append(svg);
  const root = select(svg).append('g');
  const adapter: D3Adapter = createD3Adapter({
    render({ nodes, transform }: D3GraphData) {
      root.attr('transform', transform.toString());
      const circles = root
        .selectAll<SVGCircleElement, D3GraphNode>('circle')
        .data(nodes, adapter.key);
      circles.exit().remove();
      circles
        .enter()
        .append('circle')
        .call((entered) => {
          adapter.bindNodes(entered);
        })
        .merge(circles)
        .attr('cx', (node) => node.x)
        .attr('cy', (node) => node.y)
        .attr('data-label', (node) => node.label ?? null)
        .attr('class', (node) => node.emphasis);
    },
  });
  adapter.bindSurface(select(svg));
  const circle = (id: string): SVGCircleElement =>
    root
      .selectAll<SVGCircleElement, D3GraphNode>('circle')
      .filter((node) => node.id === id)
      .node()!;
  let hovered = 'a';
  return {
    adapter,
    nodeIds: () =>
      root
        .selectAll<SVGCircleElement, D3GraphNode>('circle')
        .data()
        .map((node) => node.id),
    edges: () =>
      adapter.data.links.map(({ id, source, target, directed }) => ({
        id,
        source: source.id,
        target: target.id,
        directed,
      })),
    nodePosition: (id) => ({
      x: Number(circle(id).getAttribute('cx')),
      y: Number(circle(id).getAttribute('cy')),
    }),
    nodeLabel: (id) => circle(id).getAttribute('data-label') ?? undefined,
    isEmphasized: (id) => circle(id).getAttribute('class') === 'selected',
    nodeHandle: circle,
    clickNode: (id, additive) =>
      circle(id).dispatchEvent(mouse('click', { ctrlKey: additive })),
    hoverNode(id) {
      circle(id ?? hovered).dispatchEvent(
        new Event(id === null ? 'pointerleave' : 'pointerenter'),
      );
      hovered = id ?? hovered;
    },
    clickBackground: () => svg.dispatchEvent(mouse('click')),
    dragNode(id, { x, y }) {
      const { x: fromX, y: fromY } = adapter.data.nodes.find(
        (node) => node.id === id,
      )!;
      circle(id).dispatchEvent(mouse('mousedown', { clientX: 0, clientY: 0 }));
      const to = { clientX: x - fromX, clientY: y - fromY };
      window.dispatchEvent(mouse('mousemove', to));
      window.dispatchEvent(mouse('mouseup', to));
    },
    viewport() {
      const { x, y, k } = adapter.data.transform;
      return { x: -x / k, y: -y / k, zoom: k };
    },
    async moveViewport({ x, y, zoom }) {
      // Rueda para el zoom y arrastre para el desplazamiento, como el usuario.
      const current = adapter.data.transform.k;
      svg.dispatchEvent(
        new WheelEvent('wheel', {
          bubbles: true,
          deltaY: -Math.log2(zoom / current) / 0.002,
        }),
      );
      await new Promise((resolve) => setTimeout(resolve, 200));
      const transform = adapter.data.transform;
      svg.dispatchEvent(mouse('mousedown', { clientX: 0, clientY: 0 }));
      const to = {
        clientX: -x * zoom - transform.x,
        clientY: -y * zoom - transform.y,
      };
      window.dispatchEvent(mouse('mousemove', to));
      window.dispatchEvent(mouse('mouseup', to));
    },
    listenerCount: () => listeners.count(),
    cleanup() {
      listeners.restore();
      svg.remove();
    },
  };
}

defineAdapterConformanceSuite({ name: 'd3', create: createSvgProbe });

describe('d3', () => {
  const view = createGraphView({
    snapshot: adapterFixture(),
    positions: ADAPTER_FIXTURE_POSITIONS,
  });

  it('en Canvas resuelve los gestos por proximidad', () => {
    const canvas = document.createElement('canvas');
    const reasons: string[] = [];
    const adapter = createD3Adapter({
      render: (_data, reason) => reasons.push(reason),
    });
    adapter.bindSurface(select(canvas), { canvas: true });
    adapter.update(view);
    const events: unknown[] = [];
    adapter.subscribe((event) => events.push(event));
    canvas.dispatchEvent(mouse('click', { clientX: 101, clientY: 1 }));
    canvas.dispatchEvent(mouse('click', { clientX: 500, clientY: 500 }));
    expect(events).toEqual([
      { type: 'node-click', nodeId: 'b', additive: false },
      { type: 'background-click' },
    ]);
    adapter.highlight({ selected: new Set(['b']) });
    expect(reasons).toEqual(['graph', 'highlight']);
    adapter.dispose();
  });

  it('las relaciones apuntan a los mismos objetos que los nodos', () => {
    const adapter = createD3Adapter({ render() {} });
    adapter.update(view);
    for (const { source, target } of adapter.data.links) {
      expect(adapter.data.nodes).toContain(source);
      expect(adapter.data.nodes).toContain(target);
    }
    adapter.dispose();
  });
});
