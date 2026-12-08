import type { LayoutComputeInput, LayoutPosition } from './layout-types.js';

const DEFAULT_GAP = 40;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** Separación mínima con un nodo que ya estaba, sin superar la del layout. */
export function minimumGap({ options = {} }: LayoutComputeInput): number {
  const configured = [
    options.spacing,
    options.nodeGap,
    options.layerGap,
    options.radius,
  ].filter((value): value is number => value !== undefined && value > 0);
  return Math.min(DEFAULT_GAP, ...configured) / 2;
}

/**
 * Desplaza en espiral las posiciones ocupadas. Sin nodos previos no altera nada:
 * cada algoritmo ya reparte los suyos.
 */
export function createFreeSpots(
  occupied: readonly LayoutPosition[],
  gap: number,
): { take(wanted: LayoutPosition): LayoutPosition } {
  const cells = new Map<string, LayoutPosition[]>();
  const cellOf = (value: number) => Math.floor(value / gap);
  const add = (position: LayoutPosition) => {
    const key = `${String(cellOf(position.x))},${String(cellOf(position.y))}`;
    cells.set(key, [...(cells.get(key) ?? []), position]);
  };
  const isFree = ({ x, y }: LayoutPosition): boolean => {
    for (let column = -1; column <= 1; column += 1) {
      for (let row = -1; row <= 1; row += 1) {
        const key = `${String(cellOf(x) + column)},${String(cellOf(y) + row)}`;
        if (
          cells
            .get(key)
            ?.some((other) => Math.hypot(other.x - x, other.y - y) < gap)
        ) {
          return false;
        }
      }
    }
    return true;
  };
  for (const position of occupied) {
    add(position);
  }
  return {
    take(wanted) {
      if (occupied.length === 0) {
        return wanted;
      }
      let candidate = wanted;
      // Cada vuelta abarca más superficie, así que siempre aparece un hueco.
      for (
        let attempt = 1;
        !isFree(candidate) && attempt <= 8 * (cells.size + 1) + 64;
        attempt += 1
      ) {
        const distance = gap * Math.sqrt(attempt);
        const angle = attempt * GOLDEN_ANGLE;
        candidate = {
          ...wanted,
          x: wanted.x + distance * Math.cos(angle),
          y: wanted.y + distance * Math.sin(angle),
        };
      }
      add(candidate);
      return candidate;
    },
  };
}
