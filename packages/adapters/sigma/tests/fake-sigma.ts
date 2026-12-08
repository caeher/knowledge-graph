import { EventEmitter } from 'node:events';

import type { ViewGraph } from '@caeher/knowledge-graph-adapter-graphology';

interface Point {
  readonly x: number;
  readonly y: number;
}

type Reducer = (
  id: string,
  data: Readonly<Record<string, unknown>>,
) => Readonly<Record<string, unknown>>;

const SIZE = { width: 800, height: 600 };
/** Píxeles por unidad con la cámara en su estado inicial. */
const BASE_SCALE = 4;
const FRAME = 1000;

class FakeCamera extends EventEmitter {
  private state = { x: 0, y: 0, ratio: 1, angle: 0 };
  getState() {
    return this.state;
  }
  setState(next: Partial<typeof this.state>) {
    this.state = { ...this.state, ...next };
    this.emit('updated', this.state);
  }
}

/**
 * Sustituye a Sigma, que necesita WebGL, con la misma API: cámara en coordenadas
 * normalizadas, eje vertical hacia arriba, reductores y eventos.
 */
export class FakeSigma extends EventEmitter {
  static last: FakeSigma | undefined;
  readonly camera = new FakeCamera();
  readonly captor = new EventEmitter();
  readonly refreshes: unknown[] = [];
  killed = false;
  private bbox: unknown = null;

  constructor(
    readonly graph: ViewGraph,
    readonly container: HTMLElement,
    readonly settings: { nodeReducer: Reducer; edgeReducer: Reducer },
  ) {
    super();
    FakeSigma.last = this;
  }
  getCamera() {
    return this.camera;
  }
  getMouseCaptor() {
    return this.captor;
  }
  getDimensions() {
    return SIZE;
  }
  getBBox() {
    return { x: [0, 1], y: [0, 1] };
  }
  getCustomBBox() {
    return this.bbox;
  }
  setCustomBBox(bbox: unknown) {
    this.bbox = bbox;
  }
  graphToViewport({ x, y }: Point): Point {
    const { x: cx, y: cy, ratio } = this.camera.getState();
    const scale = BASE_SCALE / ratio;
    return {
      x: SIZE.width / 2 + (x - cx * FRAME) * scale,
      y: SIZE.height / 2 - (y - cy * FRAME) * scale,
    };
  }
  viewportToGraph({ x, y }: Point): Point {
    const { x: cx, y: cy, ratio } = this.camera.getState();
    const scale = BASE_SCALE / ratio;
    return {
      x: cx * FRAME + (x - SIZE.width / 2) / scale,
      y: cy * FRAME - (y - SIZE.height / 2) / scale,
    };
  }
  viewportToFramedGraph(point: Point): Point {
    const { x, y } = this.viewportToGraph(point);
    return { x: x / FRAME, y: y / FRAME };
  }
  refresh(options: unknown) {
    this.refreshes.push(options);
  }
  kill() {
    this.killed = true;
    this.removeAllListeners();
  }
  listenerTotal(): number {
    return [this, this.camera, this.captor]
      .flatMap((emitter) =>
        emitter.eventNames().map((name) => emitter.listenerCount(name)),
      )
      .reduce((sum, count) => sum + count, 0);
  }
  /** Coloca la cámara como haría el usuario. */
  lookAt(center: Point, zoom: number) {
    this.camera.setState({
      x: center.x / FRAME,
      y: center.y / FRAME,
      ratio: BASE_SCALE / zoom,
    });
  }
}
