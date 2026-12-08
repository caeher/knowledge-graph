import {
  normalizeGraphSnapshotInput,
  type GraphSnapshot,
} from '@caeher/knowledge-graph-graph-model';

export function sampleSnapshot(
  overrides: {
    readonly communityId?: string;
    readonly extraNode?: boolean;
  } = {},
): GraphSnapshot {
  const communityId = overrides.communityId ?? 'comm-alpha';
  const nodes = [
    {
      id: 'n-a',
      type: 'person',
      label: 'Ada',
      weight: 1,
    },
    {
      id: 'n-b',
      type: 'person',
      label: 'Bob',
      weight: 3,
    },
    {
      id: 'n-c',
      type: 'org',
      label: 'Lab',
      weight: 9,
    },
  ];
  if (overrides.extraNode === true) {
    nodes.push({ id: 'n-d', type: 'org', label: 'Depot', weight: 2 });
  }
  return normalizeGraphSnapshotInput({
    nodes,
    edges: [
      {
        id: 'e-ab',
        source: 'n-a',
        target: 'n-b',
        type: 'KNOWS',
        directed: true,
        weight: 1,
      },
      {
        id: 'e-bc',
        source: 'n-b',
        target: 'n-c',
        type: 'WORKS_AT',
        directed: false,
        weight: 4,
      },
    ],
    communities: [
      {
        id: communityId,
        memberNodeIds: ['n-a', 'n-b'],
        label: 'People',
      },
    ],
  });
}
