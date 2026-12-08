import {
  normalizeGraphSnapshotInput,
  type GraphSnapshot,
} from '@caeher/knowledge-graph-graph-model';
import {
  createSnapshotGraphQuerySource,
  type GraphQuerySource,
} from '@caeher/knowledge-graph-query-engine';

export function sampleGraph(): GraphSnapshot {
  return normalizeGraphSnapshotInput({
    nodes: [
      { id: 'n-a', type: 'person', label: 'Ada', aliases: ['Lovelace'] },
      { id: 'n-b', type: 'person', label: 'Bob' },
      { id: 'n-c', type: 'org', label: 'Lab' },
    ],
    edges: [
      {
        id: 'e-ab',
        source: 'n-a',
        target: 'n-b',
        type: 'KNOWS',
        directed: true,
      },
      {
        id: 'e-bc',
        source: 'n-b',
        target: 'n-c',
        type: 'WORKS_AT',
        directed: false,
      },
    ],
    communities: [{ id: 'comm-people', memberNodeIds: ['n-a', 'n-b'] }],
  });
}

export function richGraph(): GraphSnapshot {
  return normalizeGraphSnapshotInput({
    nodes: [
      {
        id: 'n-a',
        type: 'person',
        label: 'Ada',
        weight: 2,
        provenance: [{ origin: 'explicit' }],
      },
      {
        id: 'n-b',
        type: 'person',
        label: 'Bob',
        weight: 1,
        provenance: [{ origin: 'extracted' }],
      },
      {
        id: 'n-c',
        type: 'org',
        label: 'Lab',
        weight: 3,
        provenance: [{ origin: 'inferred' }],
      },
      {
        id: 'n-d',
        type: 'topic',
        label: 'Solo',
        weight: 1,
        provenance: [{ origin: 'explicit' }],
      },
      {
        id: 'n-e',
        type: 'person',
        label: 'Eve',
        weight: 1,
        provenance: [{ origin: 'explicit' }],
      },
    ],
    edges: [
      {
        id: 'e-ab',
        source: 'n-a',
        target: 'n-b',
        type: 'KNOWS',
        directed: true,
        weight: 1,
        confidence: 0.9,
        provenance: [{ origin: 'explicit' }],
      },
      {
        id: 'e-bc',
        source: 'n-b',
        target: 'n-c',
        type: 'WORKS_AT',
        directed: false,
        weight: 2,
        confidence: 0.4,
        provenance: [{ origin: 'inferred' }],
      },
      {
        id: 'e-ce',
        source: 'n-c',
        target: 'n-e',
        type: 'KNOWS',
        directed: true,
        weight: 1,
        confidence: 0.8,
        provenance: [{ origin: 'extracted' }],
      },
    ],
    communities: [
      { id: 'comm-people', label: 'People', memberNodeIds: ['n-a', 'n-b'] },
      { id: 'comm-org', label: 'Org', memberNodeIds: ['n-c', 'n-e'] },
    ],
  });
}

export function chainGraph(length: number): GraphSnapshot {
  const nodes = Array.from({ length }, (_, index) => ({
    id: `n-${String(index)}`,
    type: 'entity',
    label: `N${String(index)}`,
  }));
  const edges = Array.from({ length: length - 1 }, (_, index) => ({
    id: `e-${String(index)}`,
    source: `n-${String(index)}`,
    target: `n-${String(index + 1)}`,
    type: 'LINK',
    directed: true,
  }));
  return normalizeGraphSnapshotInput({ nodes, edges });
}

export function withoutNode(
  snapshot: GraphSnapshot,
  nodeId: string,
): GraphSnapshot {
  return {
    ...snapshot,
    nodes: snapshot.nodes.filter((node) => node.id !== nodeId),
    edges: snapshot.edges.filter(
      (edge) => edge.source !== nodeId && edge.target !== nodeId,
    ),
    communities: snapshot.communities.map((community) => ({
      ...community,
      memberNodeIds: community.memberNodeIds.filter((id) => id !== nodeId),
    })),
  };
}

export function trackingSource(snapshot: GraphSnapshot): {
  readonly source: GraphQuerySource;
  readonly loadedNodeIds: Set<string>;
} {
  const inner = createSnapshotGraphQuerySource({ snapshot });
  const loadedNodeIds = new Set<string>();
  const source: GraphQuerySource = {
    signal: inner.signal,
    supportsNativeTraversal: false,
    getNeighbors: (query) => inner.getNeighbors(query),
    getNode: async (id) => {
      loadedNodeIds.add(id);
      return inner.getNode(id);
    },
    getNodes: async (ids) => {
      for (const id of ids) {
        loadedNodeIds.add(id);
      }
      return inner.getNodes === undefined ? [] : inner.getNodes(ids);
    },
    getCommunity: (id) =>
      inner.getCommunity === undefined
        ? Promise.resolve(undefined)
        : inner.getCommunity(id),
  };
  return { source, loadedNodeIds };
}
