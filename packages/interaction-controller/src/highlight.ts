import type { GraphSnapshot } from '@knowledge-graph/graph-model';
import {
  createSnapshotGraphQuerySource,
  expandNeighborhood,
  findShortestPath,
} from '@knowledge-graph/query-engine';

export async function neighborIdsFor(
  snapshot: GraphSnapshot,
  nodeIds: readonly string[],
  depth: number,
): Promise<readonly string[]> {
  if (nodeIds.length === 0 || depth <= 0) {
    return [];
  }
  const source = createSnapshotGraphQuerySource({ snapshot });
  const neighborhood = await expandNeighborhood(source, {
    nodeIds,
    depth,
    direction: 'both',
  });
  const seeds = new Set(nodeIds);
  return neighborhood.nodes
    .map((node) => node.id)
    .filter((id) => !seeds.has(id))
    .sort((left, right) => left.localeCompare(right));
}

export async function pathIdsFor(
  snapshot: GraphSnapshot,
  fromNodeId: string,
  toNodeId: string,
): Promise<readonly string[]> {
  const source = createSnapshotGraphQuerySource({ snapshot });
  const path = await findShortestPath(source, {
    fromNodeId,
    toNodeId,
    direction: 'both',
  });
  return path?.nodeIds ?? [];
}

export function searchNodeIds(
  snapshot: GraphSnapshot,
  query: string,
): readonly string[] {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) {
    return [];
  }
  return snapshot.nodes
    .filter((node) => {
      if (node.id.toLowerCase().includes(needle)) {
        return true;
      }
      if (node.label.toLowerCase().includes(needle)) {
        return true;
      }
      return node.aliases.some((alias) => alias.toLowerCase().includes(needle));
    })
    .map((node) => node.id)
    .sort((left, right) => left.localeCompare(right));
}
