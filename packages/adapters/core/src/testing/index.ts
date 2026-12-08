import {
  normalizeGraphSnapshotInput,
  type GraphSnapshot,
} from '@caeher/knowledge-graph-graph-model';
import {
  applyPositions,
  applyStyle,
  createGraphView,
  type GraphView,
  type GraphViewPosition,
} from '@caeher/knowledge-graph-graph-view';
import { createInteractionController } from '@caeher/knowledge-graph-interaction-controller';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { connectController } from '../connect-controller.js';
import type {
  AdapterCapability,
  AdapterEvent,
  AdapterViewport,
  GraphAdapter,
} from '../types.js';

export interface DrawnEdge {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly directed: boolean;
}

/** Acceso a lo que la biblioteca dibuja de verdad y a sus gestos. */
export interface AdapterProbe {
  readonly adapter: GraphAdapter;
  nodeIds(): readonly string[];
  edges(): readonly DrawnEdge[];
  nodePosition(nodeId: string): GraphViewPosition;
  nodeLabel(nodeId: string): string | undefined;
  /** `true` si el nodo se dibuja destacado respecto a uno normal. */
  isEmphasized(nodeId: string): boolean;
  /** Objeto de la biblioteca que representa al nodo, para saber si se recrea. */
  nodeHandle(nodeId: string): unknown;
  clickNode(nodeId: string, additive: boolean): void;
  hoverNode(nodeId: string | null): void;
  clickBackground(): void;
  /** Obligatorio con la capacidad `node-drag`. */
  dragNode?(nodeId: string, position: GraphViewPosition): void;
  /** Obligatorios con la capacidad `viewport`. */
  viewport?(): AdapterViewport;
  moveViewport?(viewport: AdapterViewport): void | Promise<void>;
  /** Listeners que el adaptador mantiene en la biblioteca y en el DOM. */
  listenerCount(): number;
  cleanup?(): void;
}

export interface DefineAdapterConformanceSuiteOptions {
  readonly name: string;
  create(): AdapterProbe | Promise<AdapterProbe>;
}

const EDGE = { type: 'LINK', weight: 1 } as const;

/** Multigrafo con relaciones paralelas, opuestas, no dirigidas y un bucle. */
export function adapterFixture(): GraphSnapshot {
  return normalizeGraphSnapshotInput({
    nodes: [
      { id: 'a', type: 'person', label: 'Ada' },
      { id: 'b', type: 'person', label: 'Bob' },
      { id: 'c', type: 'org', label: 'Círculo "C"' },
      { id: 'raro:1 #.[x]', type: 'org', label: 'Id con símbolos' },
    ],
    edges: [
      { ...EDGE, id: 'ab-1', source: 'a', target: 'b', directed: true },
      { ...EDGE, id: 'ab-2', source: 'a', target: 'b', directed: true },
      { ...EDGE, id: 'ba', source: 'b', target: 'a', directed: true },
      { ...EDGE, id: 'bc', source: 'b', target: 'c', directed: false },
      { ...EDGE, id: 'cc', source: 'c', target: 'c', directed: true },
      {
        ...EDGE,
        id: 'c->raro',
        source: 'c',
        target: 'raro:1 #.[x]',
        directed: true,
      },
    ],
    communities: [
      { id: 'uno', memberNodeIds: ['a', 'b'] },
      { id: 'dos', memberNodeIds: ['c'] },
    ],
  });
}

export const ADAPTER_FIXTURE_POSITIONS: {
  readonly nodes: { readonly [nodeId: string]: GraphViewPosition };
} = {
  nodes: {
    a: { x: 0, y: 0 },
    b: { x: 100, y: 0 },
    c: { x: 100, y: 80 },
    'raro:1 #.[x]': { x: -50, y: 120 },
  },
};

const byId = (a: DrawnEdge, b: DrawnEdge): number => (a.id < b.id ? -1 : 1);

/** Registra la suite común de adaptadores en el archivo de prueba que la invoca. */
export function defineAdapterConformanceSuite(
  options: DefineAdapterConformanceSuiteOptions,
): void {
  describe(`conformidad del adaptador ${options.name}`, () => {
    const snapshot = adapterFixture();
    const baseView = (): GraphView =>
      createGraphView({ snapshot, positions: ADAPTER_FIXTURE_POSITIONS });
    let probe: AdapterProbe;
    const supports = (capability: AdapterCapability): boolean =>
      probe.adapter.capabilities.includes(capability);

    beforeEach(async () => {
      probe = await options.create();
    });
    afterEach(() => {
      probe.adapter.dispose();
      probe.cleanup?.();
    });

    const expectDrawn = (view: GraphView): void => {
      expect([...probe.nodeIds()].sort()).toEqual(
        view.elements.nodes.map((node) => node.id).sort(),
      );
      expect([...probe.edges()].sort(byId)).toEqual(
        view.elements.edges
          .map(({ id, source, target, directed }) => ({
            id,
            source,
            target,
            directed,
          }))
          .sort(byId),
      );
      for (const { id } of view.elements.nodes) {
        const expected = view.positions.nodes[id];
        if (expected !== undefined) {
          const actual = probe.nodePosition(id);
          expect(actual.x).toBeCloseTo(expected.x, 3);
          expect(actual.y).toBeCloseTo(expected.y, 3);
        }
        expect(probe.nodeLabel(id)).toBe(view.visuals.nodes[id]?.label);
      }
    };

    it('representa multigrafos, bucles y relaciones no dirigidas', () => {
      const view = baseView();
      probe.adapter.update(view);
      expectDrawn(view);
    });

    it('aplica altas, bajas y cambios sin recrear lo demás', () => {
      probe.adapter.update(baseView());
      const kept = probe.nodeHandle('b');
      const view = createGraphView({
        snapshot: normalizeGraphSnapshotInput({
          nodes: [
            ...snapshot.nodes.filter((node) => node.id !== 'a'),
            { id: 'd', type: 'person', label: 'Dora' },
          ],
          edges: [
            ...snapshot.edges
              .filter((edge) => edge.source !== 'a' && edge.target !== 'a')
              // Cambiar el sentido obliga a rehacer solo esa relación.
              .map((edge) =>
                edge.id === 'bc' ? { ...edge, directed: true } : edge,
              ),
            { ...EDGE, id: 'bd', source: 'b', target: 'd', directed: true },
          ],
          communities: [
            { id: 'uno', memberNodeIds: ['b', 'd'] },
            { id: 'dos', memberNodeIds: ['c'] },
          ],
        }),
        positions: {
          nodes: { ...ADAPTER_FIXTURE_POSITIONS.nodes, d: { x: 10, y: 20 } },
        },
      });
      probe.adapter.update(view);
      expectDrawn(view);
      expect(probe.nodeHandle('b')).toBe(kept);
    });

    it('mueve y cambia el estilo sin recrear los nodos', () => {
      const view = baseView();
      probe.adapter.update(view);
      const handles = view.elements.nodes.map(({ id }) => probe.nodeHandle(id));
      const moved = applyPositions(view, {
        nodes: { ...ADAPTER_FIXTURE_POSITIONS.nodes, a: { x: -30, y: 45 } },
      });
      probe.adapter.update(moved);
      expectDrawn(moved);
      const restyled = applyStyle(moved, {
        theme: 'dark',
        showNodeLabels: false,
      });
      probe.adapter.update(restyled);
      expectDrawn(restyled);
      expect(view.elements.nodes.map(({ id }) => probe.nodeHandle(id))).toEqual(
        handles,
      );
    });

    it('dibuja nodos sin posición en un sitio finito', () => {
      probe.adapter.update(createGraphView({ snapshot }));
      for (const { id } of snapshot.nodes) {
        const { x, y } = probe.nodePosition(id);
        expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
      }
    });

    it('seleccionar no reconstruye el grafo', () => {
      probe.adapter.update(baseView());
      const handle = probe.nodeHandle('a');
      expect(probe.isEmphasized('a')).toBe(false);
      probe.adapter.highlight({ selected: new Set(['a']) });
      expect(probe.isEmphasized('a')).toBe(true);
      expect(probe.isEmphasized('b')).toBe(false);
      expect(probe.nodeHandle('a')).toBe(handle);
      probe.adapter.highlight({ selected: new Set() });
      expect(probe.isEmphasized('a')).toBe(false);
    });

    it('conserva la selección al actualizar la vista', () => {
      const view = baseView();
      probe.adapter.update(view);
      probe.adapter.highlight({ selected: new Set(['a']) });
      probe.adapter.update(applyStyle(view, { theme: 'dark' }));
      expect(probe.isEmphasized('a')).toBe(true);
    });

    it('traduce los gestos a eventos comunes', () => {
      const events: AdapterEvent[] = [];
      probe.adapter.update(baseView());
      probe.adapter.subscribe((event) => {
        if (event.type !== 'viewport-change') {
          events.push(event);
        }
      });
      probe.clickNode('a', false);
      probe.clickNode('raro:1 #.[x]', true);
      probe.hoverNode('b');
      probe.hoverNode(null);
      probe.clickBackground();
      expect(events).toEqual([
        { type: 'node-click', nodeId: 'a', additive: false },
        { type: 'node-click', nodeId: 'raro:1 #.[x]', additive: true },
        { type: 'node-hover', nodeId: 'b' },
        { type: 'node-hover', nodeId: null },
        { type: 'background-click' },
      ]);
    });

    it('se sincroniza con el controlador en ambos sentidos', () => {
      const controller = createInteractionController({ graph: snapshot });
      controller.setPositions(ADAPTER_FIXTURE_POSITIONS);
      const disconnect = connectController(probe.adapter, controller);
      expectDrawn(baseView());

      probe.clickNode('a', false);
      probe.clickNode('b', true);
      expect(controller.getSnapshot().selection).toEqual(['a', 'b']);
      expect(probe.isEmphasized('b')).toBe(true);
      controller.dispatch({ type: 'hide', nodeIds: ['c'] });
      expect(probe.nodeIds()).not.toContain('c');

      disconnect();
      controller.dispatch({ type: 'show', nodeIds: ['c'] });
      expect(probe.nodeIds()).not.toContain('c');
    });

    it('arrastrar un nodo fija su posición en la vista', () => {
      if (!supports('node-drag')) {
        return;
      }
      const controller = createInteractionController({ graph: snapshot });
      controller.setPositions(ADAPTER_FIXTURE_POSITIONS);
      connectController(probe.adapter, controller);
      probe.dragNode!('b', { x: 33, y: -12 });
      const { nodes } = controller.getSnapshot().positions;
      expect(nodes['b']!.x).toBeCloseTo(33, 3);
      expect(nodes['b']!.y).toBeCloseTo(-12, 3);
      expect(nodes['a']).toEqual({ x: 0, y: 0 });
      expect(probe.adapter.view?.positions.nodes['b']).toEqual(nodes['b']);
    });

    it('comparte el encuadre con el controlador', async () => {
      if (!supports('viewport')) {
        return;
      }
      const expectClose = (
        actual: AdapterViewport,
        expected: AdapterViewport,
      ): void => {
        expect(actual.x).toBeCloseTo(expected.x, 2);
        expect(actual.y).toBeCloseTo(expected.y, 2);
        expect(actual.zoom).toBeCloseTo(expected.zoom, 2);
      };
      const controller = createInteractionController({ graph: snapshot });
      controller.setPositions(ADAPTER_FIXTURE_POSITIONS);
      connectController(probe.adapter, controller);
      const wanted = { x: 40, y: 25, zoom: 2 };
      controller.dispatch({ type: 'set-viewport', viewport: wanted });
      expectClose(probe.viewport!(), wanted);
      const moved = { x: -10, y: 15, zoom: 0.5 };
      await probe.moveViewport!(moved);
      expectClose(controller.getSnapshot().viewport, moved);
    });

    it('al desmontarse elimina sus listeners y deja de responder', () => {
      const events: AdapterEvent[] = [];
      probe.adapter.update(baseView());
      probe.adapter.subscribe((event) => events.push(event));
      expect(probe.listenerCount()).toBeGreaterThan(0);
      probe.adapter.dispose();
      expect(probe.listenerCount()).toBe(0);
      expect(probe.adapter.disposed).toBe(true);
      expect(() => {
        probe.adapter.update(baseView());
        probe.adapter.highlight({ selected: new Set(['a']) });
        probe.adapter.setViewport({ x: 0, y: 0, zoom: 1 });
        probe.adapter.dispose();
      }).not.toThrow();
      expect(events).toEqual([]);
    });
  });
}
