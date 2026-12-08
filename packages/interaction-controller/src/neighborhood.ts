import type { GraphSnapshot } from '@caeher/knowledge-graph-graph-model';

function adjacencyBoth(
  snapshot: GraphSnapshot,
): ReadonlyMap<string, readonly string[]> {
  const neighbors = new Map<string, string[]>();
  const add = (from: string, to: string): void => {
    const list = neighbors.get(from);
    if (list === undefined) {
      neighbors.set(from, [to]);
      return;
    }
    list.push(to);
  };
  for (const edge of snapshot.edges) {
    add(edge.source, edge.target);
    add(edge.target, edge.source);
  }
  return neighbors;
}

/** Nodos a distancia ≤ `depth` de las semillas, más los vecinos de los expandidos. */
export function neighborhoodNodeIds(
  snapshot: GraphSnapshot,
  seedIds: readonly string[],
  depth: number,
  expandedIds: readonly string[] = [],
): ReadonlySet<string> {
  const seeds = [...new Set(seedIds)].filter((id) =>
    snapshot.nodes.some((node) => node.id === id),
  );
  const visited = new Set<string>(seeds);
  if (seeds.length === 0) {
    return visited;
  }
  const neighbors = adjacencyBoth(snapshot);
  let frontier = seeds;
  for (let level = 0; level < depth; level += 1) {
    const next: string[] = [];
    for (const nodeId of frontier) {
      for (const neighborId of neighbors.get(nodeId) ?? []) {
        if (visited.has(neighborId)) {
          continue;
        }
        visited.add(neighborId);
        next.push(neighborId);
      }
    }
    frontier = next;
    if (frontier.length === 0) {
      break;
    }
  }
  // Un nodo expandido muestra sus vecinos aunque estén más lejos. El recorrido
  // incluye los que se añaden, así que las expansiones se encadenan.
  const expanded = new Set(expandedIds);
  for (const nodeId of visited) {
    if (expanded.has(nodeId)) {
      for (const neighborId of neighbors.get(nodeId) ?? []) {
        visited.add(neighborId);
      }
    }
  }
  return visited;
}
