import {
  normalizeGraphSnapshotInput,
  type GraphSnapshot,
} from '@knowledge-graph/graph-model';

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
