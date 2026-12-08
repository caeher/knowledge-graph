import type { GraphViewEdge } from '@caeher/knowledge-graph-graph-view';

/**
 * Desplazamiento de cada relación respecto a la recta que une sus extremos, para que las
 * paralelas no se tapen: 0 es recta y el signo indica el lado, visto desde el origen. Los
 * bucles reciben 1, 2, 3…
 */
export function parallelEdgeOffsets(
  edges: readonly Pick<GraphViewEdge, 'id' | 'source' | 'target'>[],
): ReadonlyMap<string, number> {
  const groups = new Map<string, (typeof edges)[number][]>();
  for (const edge of edges) {
    const { source, target } = edge;
    const key = JSON.stringify(
      source < target ? [source, target] : [target, source],
    );
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, [edge]);
    } else {
      group.push(edge);
    }
  }
  const offsets = new Map<string, number>();
  for (const group of groups.values()) {
    group.sort((a, b) => (a.id < b.id ? -1 : 1));
    for (const [index, { id, source, target }] of group.entries()) {
      const offset = index - (group.length - 1) / 2;
      offsets.set(
        id,
        source === target
          ? index + 1
          : offset === 0
            ? 0
            : source < target
              ? offset
              : -offset,
      );
    }
  }
  return offsets;
}
