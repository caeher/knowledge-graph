import {
  createGraphAdapter,
  edgeEmphasis,
  EMPTY_HIGHLIGHT,
  extendAdapter,
  nodeEmphasis,
  nodePosition,
  parallelEdgeOffsets,
  type AdapterHighlight,
  type GraphAdapter,
} from '@caeher/knowledge-graph-adapter-core';
import type { GraphView } from '@caeher/knowledge-graph-graph-view';
import {
  Box3,
  Group,
  Matrix4,
  Raycaster,
  Vector2,
  Vector3,
  type Camera,
} from 'three';

import { EdgeLines, type EdgeLine } from './edge-lines.js';
import { NodeCloud } from './node-cloud.js';

const CLICK_TOLERANCE_PX = 4;
const DIMMED_OPACITY = 0.12;

export interface ThreeAdapterOptions {
  /** Cámara con la que se dibuja, para saber qué nodo hay bajo el puntero. */
  readonly camera: Camera;
  /** Elemento que recibe los gestos, normalmente `renderer.domElement`. */
  readonly element: HTMLElement;
  /** Se llama cuando hay que volver a dibujar, útil si no hay un bucle continuo. */
  readonly onChange?: (() => void) | undefined;
}

export interface ThreeLabel {
  readonly nodeId: string;
  readonly text: string;
  /** Coordenadas del grafo, sin las transformaciones de la escena. */
  readonly position: Vector3;
}

export interface ThreeAdapter extends GraphAdapter {
  /** Añádalo a la escena. */
  readonly object: Group;
  /** Nodo bajo un punto en coordenadas normalizadas, de -1 a 1. */
  pick(point: { readonly x: number; readonly y: number }): string | null;
  /** Caja que contiene los nodos, para encuadrar la cámara. */
  getBounds(): Box3;
  /** Three.js no dibuja texto: estos datos sirven para superponerlo. */
  getLabels(): readonly ThreeLabel[];
  /** Posición del nodo en los buffers, o `undefined` si no está dibujado. */
  getNodeIndex(nodeId: string): number | undefined;
}

/** Dibuja la vista en un `Group` de Three.js. La escena, la cámara y el bucle son ajenos. */
export function createThreeAdapter(options: ThreeAdapterOptions): ThreeAdapter {
  const { camera, element } = options;
  const object = new Group();
  const nodes = new NodeCloud();
  const edges = new EdgeLines();
  object.add(edges.lines, nodes.points);
  let lines: EdgeLine[] = [];
  let highlight: AdapterHighlight = EMPTY_HIGHLIGHT;
  let background = '#ffffff';
  const raycaster = new Raycaster();
  const inverse = new Matrix4();
  const changed = (): void => {
    options.onChange?.();
  };

  const pick = ({ x, y }: { x: number; y: number }): string | null => {
    camera.updateMatrixWorld();
    object.updateWorldMatrix(true, false);
    raycaster.setFromCamera(new Vector2(x, y), camera);
    return nodes.pick(
      raycaster.ray.applyMatrix4(inverse.copy(object.matrixWorld).invert()),
    );
  };
  const pickEvent = (event: MouseEvent): string | null => {
    const { left, top, width, height } = element.getBoundingClientRect();
    return width === 0 || height === 0
      ? null
      : pick({
          x: ((event.clientX - left) / width) * 2 - 1,
          y: 1 - ((event.clientY - top) / height) * 2,
        });
  };
  const opacityOf = (edge: Pick<EdgeLine, 'source' | 'target'>): number =>
    edgeEmphasis(highlight, edge) === 'dimmed' ? DIMMED_OPACITY : 1;
  const createLines = (view: GraphView): EdgeLine[] => {
    const offsets = parallelEdgeOffsets(view.elements.edges);
    return view.elements.edges.map(({ id, source, target, directed }) => ({
      id,
      source,
      target,
      directed,
      offset: offsets.get(id) ?? 0,
      color: '#cccccc',
      opacity: opacityOf({ source, target }),
    }));
  };

  const adapter = createGraphAdapter({
    name: 'three',
    capabilities: ['3d'],
    apply(view, diff) {
      background = view.style.theme === 'dark' ? '#111827' : '#ffffff';
      for (const id of diff.nodesRemoved) {
        nodes.remove(id);
      }
      for (const id of diff.nodesAdded) {
        nodes.add(id);
      }
      for (const id of [...diff.nodesAdded, ...diff.nodesMoved]) {
        nodes.move(id, nodePosition(view, id));
      }
      for (const id of [
        ...diff.nodesAdded,
        ...diff.nodesUpdated,
        ...diff.nodesRestyled,
      ]) {
        const visual = view.visuals.nodes[id];
        nodes.style(id, visual?.fill ?? '#999999', visual?.size ?? 5);
        nodes.emphasize(id, nodeEmphasis(highlight, id));
      }
      if (
        diff.edgesAdded.length +
          diff.edgesRemoved.length +
          diff.edgesUpdated.length >
        0
      ) {
        lines = createLines(view);
        edges.rebuild(lines);
      }
      for (const line of lines) {
        line.color = view.visuals.edges[line.id]?.stroke ?? '#cccccc';
      }
      edges.updatePositions(nodes);
      edges.updateColors(background);
      changed();
    },
    highlight(next, ids) {
      highlight = next;
      for (const id of ids) {
        nodes.emphasize(id, nodeEmphasis(next, id));
      }
      let recolor = false;
      for (const line of lines) {
        const opacity = opacityOf(line);
        recolor ||= opacity !== line.opacity;
        line.opacity = opacity;
      }
      if (recolor) {
        edges.updateColors(background);
      }
      changed();
    },
    connect(emit) {
      let down: { x: number; y: number } | undefined;
      let hovered: string | null = null;
      const hover = (next: string | null): void => {
        if (next !== hovered) {
          hovered = next;
          emit({ type: 'node-hover', nodeId: next });
        }
      };
      const onDown = (event: MouseEvent): void => {
        down = { x: event.clientX, y: event.clientY };
      };
      const onMove = (event: MouseEvent): void => {
        // Con un botón pulsado se está girando la cámara.
        if (event.buttons === 0) {
          hover(pickEvent(event));
        }
      };
      const onLeave = (): void => {
        hover(null);
      };
      const onClick = (event: MouseEvent): void => {
        const start = down;
        down = undefined;
        if (
          start !== undefined &&
          Math.hypot(event.clientX - start.x, event.clientY - start.y) >
            CLICK_TOLERANCE_PX
        ) {
          return;
        }
        const nodeId = pickEvent(event);
        emit(
          nodeId === null
            ? { type: 'background-click' }
            : {
                type: 'node-click',
                nodeId,
                additive: event.ctrlKey || event.metaKey || event.shiftKey,
              },
        );
      };
      element.addEventListener('pointerdown', onDown);
      element.addEventListener('pointermove', onMove);
      element.addEventListener('pointerleave', onLeave);
      element.addEventListener('click', onClick);
      return () => {
        element.removeEventListener('pointerdown', onDown);
        element.removeEventListener('pointermove', onMove);
        element.removeEventListener('pointerleave', onLeave);
        element.removeEventListener('click', onClick);
      };
    },
    dispose() {
      nodes.dispose();
      edges.dispose();
      lines = [];
      object.removeFromParent();
    },
  });

  const extension: Omit<ThreeAdapter, keyof GraphAdapter> = {
    object,
    pick: (point: { readonly x: number; readonly y: number }) =>
      adapter.disposed ? null : pick(point),
    getNodeIndex: (nodeId: string) => nodes.slotOf(nodeId),
    getBounds() {
      const box = new Box3();
      for (const { id } of adapter.disposed
        ? []
        : (adapter.view?.elements.nodes ?? [])) {
        const center = nodes.position(id, new Vector3());
        const size = new Vector3().setScalar(nodes.size(id));
        box.expandByPoint(center.clone().add(size));
        box.expandByPoint(center.sub(size));
      }
      return box;
    },
    getLabels: () =>
      adapter.disposed
        ? []
        : (adapter.view?.elements.nodes ?? []).flatMap(({ id }) => {
            const text = adapter.view?.visuals.nodes[id]?.label;
            return text === undefined
              ? []
              : [
                  {
                    nodeId: id,
                    text,
                    position: nodes.position(id, new Vector3()),
                  },
                ];
          }),
  };
  return extendAdapter(adapter, extension);
}
