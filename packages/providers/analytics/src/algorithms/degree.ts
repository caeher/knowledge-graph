import type { BuiltAnalyticsGraph } from '../analytics-graph.js';

export function degreeCentrality(
  graph: BuiltAnalyticsGraph,
): Map<string, number> {
  const { nodeIds, directed } = graph;
  const count = nodeIds.length;
  if (count <= 1) {
    return new Map(nodeIds.map((id) => [id, 0]));
  }
  const scale = count - 1;
  const values = new Map<string, number>();
  for (const id of nodeIds) {
    const out = graph.outNeighbors.get(id)?.length ?? 0;
    const inCount = graph.inNeighbors.get(id)?.length ?? 0;
    const loops = directed
      ? 0
      : (graph.outNeighbors.get(id) ?? []).filter((edge) => edge.target === id)
          .length;
    const degree = directed ? out + inCount : out + loops;
    values.set(id, degree / scale);
  }
  return values;
}
