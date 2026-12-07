import type { LayoutComputeInput } from '../layout-types.js';
import { sortedNodeIds } from '../positions.js';

export function undirectedAdjacency(
  input: LayoutComputeInput,
): Map<string, string[]> {
  const adjacency = new Map<string, Set<string>>();
  for (const id of sortedNodeIds(input)) {
    adjacency.set(id, new Set());
  }
  for (const edge of input.edges) {
    adjacency.get(edge.source)?.add(edge.target);
    adjacency.get(edge.target)?.add(edge.source);
  }
  const sorted = new Map<string, string[]>();
  for (const [id, neighbors] of adjacency) {
    sorted.set(
      id,
      [...neighbors].sort((left, right) => left.localeCompare(right)),
    );
  }
  return sorted;
}

export function directedAdjacency(input: LayoutComputeInput): {
  readonly successors: Map<string, string[]>;
  readonly predecessors: Map<string, string[]>;
} {
  const successorSets = new Map<string, Set<string>>();
  const predecessorSets = new Map<string, Set<string>>();
  for (const id of sortedNodeIds(input)) {
    successorSets.set(id, new Set());
    predecessorSets.set(id, new Set());
  }
  for (const edge of input.edges) {
    if (!edge.directed) {
      continue;
    }
    successorSets.get(edge.source)?.add(edge.target);
    predecessorSets.get(edge.target)?.add(edge.source);
  }
  const successors = new Map<string, string[]>();
  const predecessors = new Map<string, string[]>();
  for (const id of sortedNodeIds(input)) {
    successors.set(
      id,
      [...(successorSets.get(id) ?? [])].sort((left, right) =>
        left.localeCompare(right),
      ),
    );
    predecessors.set(
      id,
      [...(predecessorSets.get(id) ?? [])].sort((left, right) =>
        left.localeCompare(right),
      ),
    );
  }
  return { successors, predecessors };
}

export function layersToJson(layers: ReadonlyMap<string, number>): {
  readonly [nodeId: string]: number;
} {
  const record: { [nodeId: string]: number } = {};
  const ids = [...layers.keys()].sort((left, right) =>
    left.localeCompare(right),
  );
  for (const id of ids) {
    record[id] = layers.get(id) ?? 0;
  }
  return record;
}
