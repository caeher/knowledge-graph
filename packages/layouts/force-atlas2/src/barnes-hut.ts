const MAX_DEPTH = 24;

/**
 * Árbol cuaternario que resume grupos lejanos de nodos en su centro de masas. Reutiliza sus
 * arrays entre iteraciones y limita la profundidad, así que dos nodos coincidentes no lo
 * hacen crecer sin fin.
 */
export class BarnesHutTree {
  private children = new Int32Array(0);
  private massX = new Float64Array(0);
  private massY = new Float64Array(0);
  private mass = new Float64Array(0);
  private width = new Float64Array(0);
  /** Primer nodo de cada hoja y siguiente de la misma hoja, o -1. */
  private head = new Int32Array(0);
  private readonly next: Int32Array;
  private readonly stack = new Int32Array(4 * MAX_DEPTH + 8);
  private cells = 0;

  constructor(private readonly count: number) {
    this.next = new Int32Array(count);
    this.reserve(Math.max(64, count * 2));
  }

  private reserve(size: number): void {
    const floats = (from: Float64Array) => {
      const to = new Float64Array(size);
      to.set(from);
      return to;
    };
    const children = new Int32Array(size * 4);
    children.set(this.children);
    this.children = children;
    const head = new Int32Array(size);
    head.set(this.head);
    this.head = head;
    this.massX = floats(this.massX);
    this.massY = floats(this.massY);
    this.mass = floats(this.mass);
    this.width = floats(this.width);
  }

  private createCell(width: number): number {
    if (this.cells === this.mass.length) {
      this.reserve(this.cells * 2);
    }
    const cell = this.cells;
    this.cells += 1;
    this.children.fill(-1, cell * 4, cell * 4 + 4);
    this.massX[cell] = 0;
    this.massY[cell] = 0;
    this.mass[cell] = 0;
    this.width[cell] = width;
    this.head[cell] = -1;
    return cell;
  }

  private addMass(cell: number, x: number, y: number, mass: number): void {
    this.massX[cell]! += x * mass;
    this.massY[cell]! += y * mass;
    this.mass[cell]! += mass;
  }

  build(positions: Float64Array, masses: Float64Array): void {
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (let node = 0; node < this.count; node += 1) {
      const x = positions[node * 2]!;
      const y = positions[node * 2 + 1]!;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    const width = Math.max(maxX - minX, maxY - minY, 1e-6) * 1.000_001;
    this.cells = 0;
    this.createCell(width);
    for (let node = 0; node < this.count; node += 1) {
      this.insert(node, positions, masses, minX, minY, width);
    }
    for (let cell = 0; cell < this.cells; cell += 1) {
      this.massX[cell]! /= this.mass[cell]!;
      this.massY[cell]! /= this.mass[cell]!;
    }
  }

  private childAt(cell: number, quadrant: number, width: number): number {
    const existing = this.children[cell * 4 + quadrant]!;
    if (existing !== -1) {
      return existing;
    }
    const created = this.createCell(width);
    this.children[cell * 4 + quadrant] = created;
    return created;
  }

  private insert(
    node: number,
    positions: Float64Array,
    masses: Float64Array,
    minX: number,
    minY: number,
    rootWidth: number,
  ): void {
    const x = positions[node * 2]!;
    const y = positions[node * 2 + 1]!;
    let cell = 0;
    let centerX = minX + rootWidth / 2;
    let centerY = minY + rootWidth / 2;
    let half = rootWidth / 2;
    for (let depth = 0; ; depth += 1) {
      const wasEmpty = this.mass[cell] === 0;
      const resident = this.head[cell]!;
      this.addMass(cell, x, y, masses[node]!);
      if (wasEmpty || depth === MAX_DEPTH) {
        this.next[node] = resident;
        this.head[cell] = node;
        return;
      }
      if (resident !== -1) {
        // La hoja pasa a ser interior y su nodo baja un nivel.
        const rx = positions[resident * 2]!;
        const ry = positions[resident * 2 + 1]!;
        const child = this.childAt(
          cell,
          (rx >= centerX ? 1 : 0) + (ry >= centerY ? 2 : 0),
          half,
        );
        this.addMass(child, rx, ry, masses[resident]!);
        this.head[child] = resident;
        this.next[resident] = -1;
        this.head[cell] = -1;
      }
      const right = x >= centerX;
      const below = y >= centerY;
      cell = this.childAt(cell, (right ? 1 : 0) + (below ? 2 : 0), half);
      half /= 2;
      centerX += right ? half : -half;
      centerY += below ? half : -half;
    }
  }

  /** Suma a `forces` la repulsión que recibe `node` del resto. */
  repel(
    node: number,
    positions: Float64Array,
    masses: Float64Array,
    theta: number,
    coefficient: number,
    forces: Float64Array,
  ): void {
    const x = positions[node * 2]!;
    const y = positions[node * 2 + 1]!;
    const strength = coefficient * masses[node]!;
    let fx = 0;
    let fy = 0;
    let top = 1;
    this.stack[0] = 0;
    while (top > 0) {
      top -= 1;
      const cell = this.stack[top]!;
      const resident = this.head[cell]!;
      if (resident !== -1) {
        for (let other = resident; other !== -1; other = this.next[other]!) {
          if (other !== node) {
            const dx = x - positions[other * 2]!;
            const dy = y - positions[other * 2 + 1]!;
            const squared = dx * dx + dy * dy;
            if (squared > 1e-9) {
              const factor = (strength * masses[other]!) / squared;
              fx += dx * factor;
              fy += dy * factor;
            }
          }
        }
        continue;
      }
      const dx = x - this.massX[cell]!;
      const dy = y - this.massY[cell]!;
      const squared = dx * dx + dy * dy;
      const width = this.width[cell]!;
      if (width * width < theta * theta * squared) {
        const factor = (strength * this.mass[cell]!) / squared;
        fx += dx * factor;
        fy += dy * factor;
        continue;
      }
      for (let child = cell * 4; child < cell * 4 + 4; child += 1) {
        if (this.children[child] !== -1) {
          this.stack[top] = this.children[child]!;
          top += 1;
        }
      }
    }
    forces[node * 2]! += fx;
    forces[node * 2 + 1]! += fy;
  }
}
