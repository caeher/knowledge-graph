import type { NodeEmphasis } from '@caeher/knowledge-graph-adapter-core';
import type { GraphViewPosition } from '@caeher/knowledge-graph-graph-view';
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Points,
  ShaderMaterial,
  Vector2,
  Vector3,
  type Ray,
} from 'three';

const EMPHASIS_CODE: Record<NodeEmphasis, number> = {
  normal: 0,
  highlighted: 0,
  selected: 1,
  hovered: 2,
  dimmed: 3,
};

/** El radio se mide en unidades del grafo, con cámaras en perspectiva y ortográficas. */
const VERTEX_SHADER = /* glsl */ `
attribute vec3 nodeColor;
attribute float nodeSize;
attribute float emphasis;
uniform float viewportHeight;
varying vec3 vColor;
varying float vEmphasis;
void main() {
  vColor = nodeColor;
  vEmphasis = emphasis;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = nodeSize * projectionMatrix[1][1] * viewportHeight / gl_Position.w;
}
`;

const FRAGMENT_SHADER = /* glsl */ `
uniform vec3 accent;
varying vec3 vColor;
varying float vEmphasis;
void main() {
  float distanceToCenter = length(gl_PointCoord - 0.5) * 2.0;
  if (distanceToCenter > 1.0) discard;
  bool ring = vEmphasis > 0.5 && vEmphasis < 2.5 && distanceToCenter > 0.7;
  gl_FragColor = vec4(ring ? accent : vColor, vEmphasis > 2.5 ? 0.15 : 1.0);
  #include <colorspace_fragment>
}
`;

/** Nodos en un único buffer. Cada uno conserva su hueco mientras existe. */
export class NodeCloud {
  readonly geometry = new BufferGeometry();
  readonly material = new ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    uniforms: {
      viewportHeight: { value: 1 },
      accent: { value: new Color('#f59e0b') },
    },
    transparent: true,
  });
  readonly points = new Points(this.geometry, this.material);
  private readonly slots = new Map<string, number>();
  private readonly ids: (string | undefined)[] = [];
  private readonly free: number[] = [];
  private readonly color = new Color();
  private readonly center = new Vector3();
  private positions = new Float32Array(0);
  private colors = new Float32Array(0);
  private sizes = new Float32Array(0);
  private emphasis = new Float32Array(0);

  constructor() {
    // Los límites cambian con cada movimiento: es más barato no descartar el objeto.
    this.points.frustumCulled = false;
    const size = new Vector2();
    this.points.onBeforeRender = (renderer) => {
      renderer.getDrawingBufferSize(size);
      this.material.uniforms['viewportHeight']!.value = size.y;
    };
    this.reserve(64);
  }

  private reserve(capacity: number): void {
    const grow = (from: Float32Array, items: number) => {
      const to = new Float32Array(capacity * items);
      to.set(from);
      return to;
    };
    this.positions = grow(this.positions, 3);
    this.colors = grow(this.colors, 3);
    this.sizes = grow(this.sizes, 1);
    this.emphasis = grow(this.emphasis, 1);
    // `dispose` libera los buffers anteriores; la geometría se vuelve a subir al dibujar.
    this.geometry.dispose();
    this.geometry.setAttribute(
      'position',
      new BufferAttribute(this.positions, 3),
    );
    this.geometry.setAttribute(
      'nodeColor',
      new BufferAttribute(this.colors, 3),
    );
    this.geometry.setAttribute('nodeSize', new BufferAttribute(this.sizes, 1));
    this.geometry.setAttribute(
      'emphasis',
      new BufferAttribute(this.emphasis, 1),
    );
  }

  private touch(attribute: string): void {
    this.geometry.getAttribute(attribute).needsUpdate = true;
  }

  slotOf(id: string): number | undefined {
    return this.slots.get(id);
  }

  add(id: string): void {
    const slot = this.free.pop() ?? this.ids.length;
    if (slot >= this.sizes.length) {
      this.reserve(this.sizes.length * 2);
    }
    this.slots.set(id, slot);
    this.ids[slot] = id;
    this.geometry.setDrawRange(0, this.ids.length);
  }

  remove(id: string): void {
    const slot = this.slots.get(id);
    if (slot !== undefined) {
      this.slots.delete(id);
      this.ids[slot] = undefined;
      this.free.push(slot);
      // Con tamaño cero no se dibuja ni se puede señalar.
      this.sizes[slot] = 0;
      this.emphasis[slot] = 0;
      this.touch('nodeSize');
      this.touch('emphasis');
    }
  }

  move(id: string, { x, y, z }: GraphViewPosition): void {
    this.positions.set([x, y, z ?? 0], this.slots.get(id)! * 3);
    this.touch('position');
  }

  style(id: string, color: string, size: number): void {
    const slot = this.slots.get(id)!;
    this.color.set(color).toArray(this.colors, slot * 3);
    this.sizes[slot] = size;
    this.touch('nodeColor');
    this.touch('nodeSize');
  }

  emphasize(id: string, emphasis: NodeEmphasis): void {
    const slot = this.slots.get(id);
    if (slot !== undefined) {
      this.emphasis[slot] = EMPHASIS_CODE[emphasis];
      this.touch('emphasis');
    }
  }

  position(id: string, target: Vector3): Vector3 {
    return target.fromArray(this.positions, this.slots.get(id)! * 3);
  }

  size(id: string): number {
    return this.sizes[this.slots.get(id)!]!;
  }

  /** Nodo más cercano al origen de un rayo en coordenadas del grafo. */
  pick(ray: Ray): string | null {
    let nearest = Number.POSITIVE_INFINITY;
    let found: string | null = null;
    for (const [slot, id] of this.ids.entries()) {
      if (id === undefined) {
        continue;
      }
      this.center.fromArray(this.positions, slot * 3);
      const along = this.center.clone().sub(ray.origin).dot(ray.direction);
      if (
        along >= 0 &&
        along < nearest &&
        ray.distanceSqToPoint(this.center) <= this.sizes[slot]! ** 2
      ) {
        nearest = along;
        found = id;
      }
    }
    return found;
  }

  dispose(): void {
    this.points.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
    this.slots.clear();
    this.ids.length = 0;
  }
}
