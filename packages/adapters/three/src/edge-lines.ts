import {
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
} from 'three';

import type { NodeCloud } from './node-cloud.js';

const CURVE_SEGMENTS = 12;
const CURVE_STEP = 0.2;
const UP = new Vector3(0, 1, 0);
const DEPTH = new Vector3(0, 0, 1);

export interface EdgeLine {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly directed: boolean;
  /** Separación respecto a la recta; 0 es recta. */
  readonly offset: number;
  color: string;
  opacity: number;
}

/** Relaciones en un buffer de segmentos y una punta de flecha por cada una dirigida. */
export class EdgeLines {
  readonly lineMaterial = new LineBasicMaterial({
    vertexColors: true,
    transparent: true,
  });
  readonly arrowGeometry = new ConeGeometry(1, 3, 8);
  readonly arrowMaterial = new MeshBasicMaterial();
  readonly lines = new LineSegments(new BufferGeometry(), this.lineMaterial);
  arrows: InstancedMesh | undefined;
  private edges: readonly EdgeLine[] = [];
  private starts: number[] = [];
  private arrowIndex = new Map<string, number>();

  constructor() {
    this.arrowGeometry.translate(0, -1.5, 0);
    this.lines.frustumCulled = false;
  }

  private removeArrows(): void {
    this.arrows?.removeFromParent();
    this.arrows?.dispose();
    this.arrows = undefined;
  }

  /** Reserva los buffers; solo hace falta si cambian las relaciones. */
  rebuild(edges: readonly EdgeLine[]): void {
    this.edges = edges;
    this.starts = [];
    this.arrowIndex = new Map();
    let vertices = 0;
    for (const edge of edges) {
      this.starts.push(vertices);
      vertices += (edge.offset === 0 ? 1 : CURVE_SEGMENTS) * 2;
      if (edge.directed) {
        this.arrowIndex.set(edge.id, this.arrowIndex.size);
      }
    }
    this.lines.geometry.dispose();
    this.lines.geometry = new BufferGeometry()
      .setAttribute(
        'position',
        new BufferAttribute(new Float32Array(vertices * 3), 3),
      )
      .setAttribute(
        'color',
        new BufferAttribute(new Float32Array(vertices * 4), 4),
      );
    this.removeArrows();
    if (this.arrowIndex.size > 0) {
      this.arrows = new InstancedMesh(
        this.arrowGeometry,
        this.arrowMaterial,
        this.arrowIndex.size,
      );
      this.arrows.frustumCulled = false;
      this.lines.parent?.add(this.arrows);
    }
  }

  /** Puntos de una relación: recta, curva o bucle. */
  private path(edge: EdgeLine, nodes: NodeCloud): Vector3[] {
    const from = nodes.position(edge.source, new Vector3());
    const to = nodes.position(edge.target, new Vector3());
    if (edge.source === edge.target) {
      const radius = nodes.size(edge.source) * (0.8 + 0.4 * edge.offset);
      return Array.from({ length: CURVE_SEGMENTS + 1 }, (_, index) => {
        const angle = (index / CURVE_SEGMENTS) * Math.PI * 2 - Math.PI / 2;
        return new Vector3(
          from.x + radius * Math.cos(angle),
          from.y + radius + radius * Math.sin(angle),
          from.z,
        );
      });
    }
    if (edge.offset === 0) {
      return [from, to];
    }
    const direction = to.clone().sub(from);
    const side = direction.clone().cross(DEPTH);
    // Una relación paralela al eje z no tiene perpendicular en el plano.
    if (side.lengthSq() < 1e-9) {
      side.copy(UP);
    }
    side.setLength(direction.length() * CURVE_STEP * edge.offset * 2);
    const control = from.clone().add(to).multiplyScalar(0.5).add(side);
    return Array.from({ length: CURVE_SEGMENTS + 1 }, (_, index) => {
      const t = index / CURVE_SEGMENTS;
      return from
        .clone()
        .multiplyScalar((1 - t) ** 2)
        .addScaledVector(control, 2 * t * (1 - t))
        .addScaledVector(to, t * t);
    });
  }

  updatePositions(nodes: NodeCloud): void {
    const attribute = this.lines.geometry.getAttribute('position');
    const matrix = new Matrix4();
    const rotation = new Quaternion();
    for (const [index, edge] of this.edges.entries()) {
      const path = this.path(edge, nodes);
      let vertex = this.starts[index]!;
      for (let segment = 1; segment < path.length; segment += 1) {
        for (const point of [path[segment - 1]!, path[segment]!]) {
          attribute.setXYZ(vertex, point.x, point.y, point.z);
          vertex += 1;
        }
      }
      const arrow = this.arrowIndex.get(edge.id);
      if (arrow !== undefined) {
        const tip = path.at(-1)!;
        const direction = tip.clone().sub(path.at(-2)!).normalize();
        const size = nodes.size(edge.target);
        // La punta toca el borde del nodo, no su centro.
        tip.addScaledVector(direction, -size);
        const scale = Math.max(size * 0.25, 0.5);
        matrix.compose(
          tip,
          rotation.setFromUnitVectors(UP, direction),
          new Vector3(scale, scale, scale),
        );
        this.arrows!.setMatrixAt(arrow, matrix);
      }
    }
    attribute.needsUpdate = true;
    if (this.arrows !== undefined) {
      this.arrows.instanceMatrix.needsUpdate = true;
    }
  }

  updateColors(background: string): void {
    const attribute = this.lines.geometry.getAttribute('color');
    const color = new Color();
    const mixed = new Color();
    const behind = new Color(background);
    for (const [index, edge] of this.edges.entries()) {
      color.set(edge.color);
      const end = this.starts[index + 1] ?? attribute.count;
      for (let vertex = this.starts[index]!; vertex < end; vertex += 1) {
        attribute.setXYZW(vertex, color.r, color.g, color.b, edge.opacity);
      }
      const arrow = this.arrowIndex.get(edge.id);
      if (arrow !== undefined) {
        // Las instancias no tienen opacidad propia: se mezclan con el fondo.
        this.arrows!.setColorAt(
          arrow,
          mixed.copy(behind).lerp(color, edge.opacity),
        );
      }
    }
    attribute.needsUpdate = true;
    if (this.arrows?.instanceColor != null) {
      this.arrows.instanceColor.needsUpdate = true;
    }
  }

  dispose(): void {
    this.removeArrows();
    this.lines.removeFromParent();
    this.lines.geometry.dispose();
    this.lineMaterial.dispose();
    this.arrowGeometry.dispose();
    this.arrowMaterial.dispose();
    this.edges = [];
  }
}
