export type PathCostKind = 'identity' | 'reciprocal' | 'one-minus';

export type PathCostFn = (affinity: number) => number;

export type PathCost = PathCostKind | PathCostFn;

/**
 * Convierte el peso del modelo (afinidad: mayor = más relacionado) en un
 * coste de ruta (menor = mejor). `reciprocal` es el valor por defecto.
 */
export function resolvePathCost(cost: PathCost | undefined): PathCostFn {
  if (typeof cost === 'function') {
    return cost;
  }
  const kind = cost ?? 'reciprocal';
  switch (kind) {
    case 'identity':
      return (affinity) => affinity;
    case 'reciprocal':
      return (affinity) =>
        affinity === 0 ? Number.POSITIVE_INFINITY : 1 / affinity;
    case 'one-minus':
      return (affinity) => 1 - affinity;
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}

export function isUsablePathCost(cost: number): boolean {
  return Number.isFinite(cost) && cost >= 0;
}
