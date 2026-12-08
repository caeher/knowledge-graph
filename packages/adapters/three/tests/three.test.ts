import {
  adapterFixture,
  ADAPTER_FIXTURE_POSITIONS,
  defineAdapterConformanceSuite,
  type AdapterProbe,
} from '@caeher/knowledge-graph-adapter-core/testing';
import { createGraphView } from '@caeher/knowledge-graph-graph-view';
import {
  InstancedMesh,
  LineSegments,
  OrthographicCamera,
  PerspectiveCamera,
  Points,
  Scene,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { describe, expect, it, vi } from 'vitest';

import { createThreeAdapter, type ThreeAdapter } from '../src/index.js';

const WIDTH = 800;
const HEIGHT = 600;

function setup() {
  const element = document.createElement('div');
  element.getBoundingClientRect = () => new DOMRect(0, 0, WIDTH, HEIGHT);
  let listeners = 0;
  const add = element.addEventListener.bind(element);
  const remove = element.removeEventListener.bind(element);
  vi.spyOn(element, 'addEventListener').mockImplementation(
    (...args: Parameters<typeof add>) => {
      listeners += 1;
      add(...args);
    },
  );
  vi.spyOn(element, 'removeEventListener').mockImplementation(
    (...args: Parameters<typeof remove>) => {
      listeners -= 1;
      remove(...args);
    },
  );
  const camera = new OrthographicCamera(-400, 400, 300, -300, 0.1, 2000);
  camera.position.z = 1000;
  const adapter = createThreeAdapter({ camera, element });
  const scene = new Scene();
  scene.add(adapter.object);
  return { adapter, camera, element, scene, listeners: () => listeners };
}

const points = (adapter: ThreeAdapter): Points =>
  adapter.object.children.find((child) => child instanceof Points)!;

function createProbe(): AdapterProbe {
  const { adapter, camera, element, listeners } = setup();
  const attribute = (name: string) =>
    points(adapter).geometry.getAttribute(name);
  const at = (id: string): Vector3 =>
    new Vector3().fromBufferAttribute(
      attribute('position') as never,
      adapter.getNodeIndex(id)!,
    );
  const dispatch = (type: string, at_: Vector3, init: MouseEventInit = {}) => {
    const point = at_.clone().project(camera);
    element.dispatchEvent(
      new MouseEvent(type, {
        clientX: ((point.x + 1) / 2) * WIDTH,
        clientY: ((1 - point.y) / 2) * HEIGHT,
        ...init,
      }),
    );
  };
  return {
    adapter,
    nodeIds: () =>
      adapter
        .view!.elements.nodes.map(({ id }) => id)
        .filter((id) => adapter.getNodeIndex(id) !== undefined),
    edges() {
      const arrows = adapter.object.children.find(
        (child): child is InstancedMesh => child instanceof InstancedMesh,
      );
      const edges = adapter.view!.elements.edges;
      // Hay una flecha por relación dirigida y ninguna por las demás.
      expect(arrows?.count ?? 0).toBe(
        edges.filter((edge) => edge.directed).length,
      );
      return edges.map(({ id, source, target, directed }) => ({
        id,
        source,
        target,
        directed,
      }));
    },
    nodePosition: at,
    nodeLabel: (id) =>
      adapter.getLabels().find((label) => label.nodeId === id)?.text,
    isEmphasized: (id) =>
      attribute('emphasis').getX(adapter.getNodeIndex(id)!) === 1,
    nodeHandle: (id) => adapter.getNodeIndex(id),
    clickNode: (id, additive) => {
      dispatch('click', at(id), { ctrlKey: additive });
    },
    hoverNode: (id) => {
      if (id === null) {
        element.dispatchEvent(new MouseEvent('pointerleave'));
      } else {
        dispatch('pointermove', at(id));
      }
    },
    clickBackground: () => {
      dispatch('click', new Vector3(350, -250, 0));
    },
    listenerCount: listeners,
  };
}

defineAdapterConformanceSuite({ name: 'three', create: createProbe });

describe('three', () => {
  const snapshot = adapterFixture();
  const view = createGraphView({
    snapshot,
    positions: {
      nodes: { ...ADAPTER_FIXTURE_POSITIONS.nodes, a: { x: 1, y: 2, z: 30 } },
    },
  });

  it('conserva la profundidad y deja en un plano lo que no la tiene', () => {
    const { adapter } = setup();
    adapter.update(view);
    const position = points(adapter).geometry.getAttribute('position');
    expect(position.getZ(adapter.getNodeIndex('a')!)).toBe(30);
    expect(position.getZ(adapter.getNodeIndex('b')!)).toBe(0);
    adapter.dispose();
  });

  it('señala el nodo más cercano a la cámara', () => {
    const element = document.createElement('div');
    const camera = new PerspectiveCamera(50, 1, 0.1, 1000);
    camera.position.z = 200;
    const adapter = createThreeAdapter({ camera, element });
    adapter.update(
      createGraphView({
        snapshot,
        positions: {
          nodes: {
            a: { x: 0, y: 0, z: -50 },
            b: { x: 0, y: 0, z: 50 },
            c: { x: 0, y: 0, z: 400 },
          },
        },
      }),
    );
    // `c` queda detrás de la cámara.
    expect(adapter.pick({ x: 0, y: 0 })).toBe('b');
    adapter.object.position.x = 1000;
    expect(adapter.pick({ x: 0, y: 0 })).toBeNull();
    adapter.dispose();
  });

  it('girar la cámara no cuenta como un clic', () => {
    const { adapter, element } = setup();
    adapter.update(view);
    const listener = vi.fn();
    adapter.subscribe(listener);
    element.dispatchEvent(new MouseEvent('pointerdown', { clientX: 10 }));
    element.dispatchEvent(new MouseEvent('click', { clientX: 90 }));
    expect(listener).not.toHaveBeenCalled();
    adapter.dispose();
  });

  it('crece sin perder los nodos que ya tenía', () => {
    const { adapter } = setup();
    adapter.update(view);
    const extra = Array.from({ length: 200 }, (_, index) => ({
      ...snapshot.nodes[0]!,
      id: `n${String(index)}`,
    }));
    adapter.update(
      createGraphView({
        snapshot: { ...snapshot, nodes: [...snapshot.nodes, ...extra] },
        positions: view.positions,
      }),
    );
    const { geometry } = points(adapter);
    expect(geometry.drawRange.count).toBe(204);
    expect(geometry.getAttribute('position').getZ(0)).toBe(30);
    adapter.dispose();
  });

  it('al liberarse suelta toda la memoria de la GPU', () => {
    const { adapter, scene } = setup();
    const pending = new Set<unknown>();
    // Three.js libera cada recurso cuando recibe su evento `dispose`.
    const track = (): void => {
      adapter.object.traverse((child) => {
        if (
          child instanceof Points ||
          child instanceof LineSegments ||
          child instanceof InstancedMesh
        ) {
          const resources = [
            child.geometry as BufferGeometry,
            child.material as Material,
            ...(child instanceof InstancedMesh ? [child] : []),
          ];
          for (const resource of resources) {
            pending.add(resource);
            (resource as BufferGeometry).addEventListener('dispose', () => {
              pending.delete(resource);
            });
          }
        }
      });
    };
    adapter.update(view);
    track();
    // Cambiar las relaciones sustituye buffers, que tampoco deben quedar atrás.
    adapter.update(
      createGraphView({
        snapshot: { ...snapshot, edges: snapshot.edges.slice(1) },
        positions: view.positions,
      }),
    );
    track();
    expect(pending.size).toBeGreaterThanOrEqual(6);
    adapter.dispose();
    expect(pending.size).toBe(0);
    expect(scene.children).toEqual([]);
  });
});
