import type {
  GraphView,
  GraphViewDiff,
  GraphViewPosition,
  GraphViewVisuals,
} from './types.js';

function sortedIds(ids: Iterable<string>): string[] {
  return [...ids].sort((left, right) =>
    left < right ? -1 : Number(left > right),
  );
}

function idSet(ids: readonly { readonly id: string }[]): Set<string> {
  return new Set(ids.map((item) => item.id));
}

function addedAndRemoved(
  previous: ReadonlySet<string>,
  next: ReadonlySet<string>,
): { added: string[]; removed: string[] } {
  const added: string[] = [];
  const removed: string[] = [];
  for (const id of next) {
    if (!previous.has(id)) {
      added.push(id);
    }
  }
  for (const id of previous) {
    if (!next.has(id)) {
      removed.push(id);
    }
  }
  return { added: sortedIds(added), removed: sortedIds(removed) };
}

function samePosition(
  left: GraphViewPosition | undefined,
  right: GraphViewPosition | undefined,
): boolean {
  if (left === undefined || right === undefined) {
    return left === right;
  }
  return left.x === right.x && left.y === right.y && left.z === right.z;
}

/** Igualdad por contenido, sin depender del orden de las claves. */
function sameData(left: unknown, right: unknown): boolean {
  if (
    left === right ||
    typeof left !== 'object' ||
    typeof right !== 'object' ||
    left === null ||
    right === null
  ) {
    return Object.is(left, right);
  }
  const a = left as Readonly<Record<string, unknown>>;
  const b = right as Readonly<Record<string, unknown>>;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => sameData(a[key], b[key]))
  );
}

function restyledIds(
  previous: GraphViewVisuals['nodes'] | GraphViewVisuals['edges'],
  next: GraphViewVisuals['nodes'] | GraphViewVisuals['edges'],
  shared: ReadonlySet<string>,
): string[] {
  return sortedIds(
    [...shared].filter((id) => !sameData(previous[id], next[id])),
  );
}

function updatedIds(
  previous: readonly { readonly id: string }[],
  next: readonly { readonly id: string }[],
): string[] {
  if (previous === next) {
    return [];
  }
  const before = new Map(previous.map((item) => [item.id, item]));
  return sortedIds(
    next
      .filter(
        (item) => before.has(item.id) && !sameData(before.get(item.id), item),
      )
      .map((item) => item.id),
  );
}

export function diffGraphViews(
  previous: GraphView,
  next: GraphView,
): GraphViewDiff {
  const prevNodes = idSet(previous.elements.nodes);
  const nextNodes = idSet(next.elements.nodes);
  const prevEdges = idSet(previous.elements.edges);
  const nextEdges = idSet(next.elements.edges);
  const prevCommunities = idSet(previous.elements.communities);
  const nextCommunities = idSet(next.elements.communities);

  const nodes = addedAndRemoved(prevNodes, nextNodes);
  const edges = addedAndRemoved(prevEdges, nextEdges);
  const communities = addedAndRemoved(prevCommunities, nextCommunities);

  const sharedNodes = new Set([...nextNodes].filter((id) => prevNodes.has(id)));
  const sharedEdges = new Set([...nextEdges].filter((id) => prevEdges.has(id)));

  const nodesMoved = sortedIds(
    [...sharedNodes].filter(
      (id) =>
        !samePosition(previous.positions.nodes[id], next.positions.nodes[id]),
    ),
  );

  return {
    nodesAdded: nodes.added,
    nodesRemoved: nodes.removed,
    nodesUpdated: updatedIds(previous.elements.nodes, next.elements.nodes),
    nodesMoved,
    nodesRestyled: restyledIds(
      previous.visuals.nodes,
      next.visuals.nodes,
      sharedNodes,
    ),
    edgesAdded: edges.added,
    edgesRemoved: edges.removed,
    edgesUpdated: updatedIds(previous.elements.edges, next.elements.edges),
    edgesRestyled: restyledIds(
      previous.visuals.edges,
      next.visuals.edges,
      sharedEdges,
    ),
    communitiesAdded: communities.added,
    communitiesRemoved: communities.removed,
    communitiesUpdated: updatedIds(
      previous.elements.communities,
      next.elements.communities,
    ),
  };
}
