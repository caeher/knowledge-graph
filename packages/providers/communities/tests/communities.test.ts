import type {
  CommunityDetectionAlgorithm,
  CommunityDetectionOptions,
  CommunityDetectionResult,
  CommunityGraphEdge,
  CommunityGraphNode,
  ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { createCommunityProvider } from '../src/index.js';

const provider = createCommunityProvider();

const ctx: ProcessingContext = {
  workspace: { root: 'test' },
  logger: { debug() {}, info() {}, warn() {}, error() {} },
  signal: new AbortController().signal,
  executionId: 'test',
};

function cliqueEdges(
  nodeIds: readonly string[],
  prefix: string,
): CommunityGraphEdge[] {
  const edges: CommunityGraphEdge[] = [];
  for (let i = 0; i < nodeIds.length; i += 1) {
    for (let j = i + 1; j < nodeIds.length; j += 1) {
      edges.push({
        id: `${prefix}-${nodeIds[i]}-${nodeIds[j]}`,
        source: nodeIds[i]!,
        target: nodeIds[j]!,
        weight: 1,
        directed: false,
      });
    }
  }
  return edges;
}

/** Two K4 cliques joined by a single bridge. */
const BARBELL_A = ['a1', 'a2', 'a3', 'a4'] as const;
const BARBELL_B = ['b1', 'b2', 'b3', 'b4'] as const;
const BARBELL_NODES: CommunityGraphNode[] = [...BARBELL_A, ...BARBELL_B].map(
  (id) => ({ id }),
);
const BARBELL_EDGES: CommunityGraphEdge[] = [
  ...cliqueEdges(BARBELL_A, 'a'),
  ...cliqueEdges(BARBELL_B, 'b'),
  {
    id: 'bridge',
    source: 'a1',
    target: 'b1',
    weight: 1,
    directed: false,
  },
];

const DISCONNECTED_NODES: CommunityGraphNode[] = [
  { id: 'p1' },
  { id: 'p2' },
  { id: 'q1' },
  { id: 'q2' },
  { id: 'solo' },
];
const DISCONNECTED_EDGES: CommunityGraphEdge[] = [
  { source: 'p1', target: 'p2', weight: 1, directed: false },
  { source: 'q1', target: 'q2', weight: 1, directed: false },
];

async function detect(
  nodes: readonly CommunityGraphNode[],
  edges: readonly CommunityGraphEdge[],
  options?: CommunityDetectionOptions,
): Promise<CommunityDetectionResult> {
  return provider.detect({ nodes, edges, options }, ctx);
}

function groups(result: CommunityDetectionResult): string[][] {
  return result.communities
    .map((community) =>
      [...community.memberNodeIds].sort((a, b) => a.localeCompare(b)),
    )
    .sort((left, right) => (left[0] ?? '').localeCompare(right[0] ?? ''));
}

function communityOf(
  result: CommunityDetectionResult,
  nodeId: string,
): string | undefined {
  return result.communities.find((community) =>
    community.memberNodeIds.includes(nodeId),
  )?.id;
}

function expectSamePartition(
  left: CommunityDetectionResult,
  right: CommunityDetectionResult,
): void {
  expect(groups(left)).toEqual(groups(right));
}

describe('createCommunityProvider', () => {
  it('declares louvain, leiden, label-propagation, connected-components and girvan-newman', () => {
    expect(provider.kind).toBe('community');
    expect(provider.capabilities).toEqual([
      'louvain',
      'leiden',
      'label-propagation',
      'connected-components',
      'girvan-newman',
    ]);
  });

  it('recovers the two cliques of a barbell graph', async () => {
    const algorithms: CommunityDetectionAlgorithm[] = [
      'louvain',
      'label-propagation',
    ];
    for (const algorithm of algorithms) {
      const result = await detect(BARBELL_NODES, BARBELL_EDGES, {
        algorithm,
        seed: 7,
        directed: false,
      });
      expect(groups(result), algorithm).toEqual([
        ['a1', 'a2', 'a3', 'a4'],
        ['b1', 'b2', 'b3', 'b4'],
      ]);
    }
  });

  it('recovers disconnected components including isolates', async () => {
    const result = await detect(DISCONNECTED_NODES, DISCONNECTED_EDGES, {
      algorithm: 'connected-components',
    });
    expect(groups(result)).toEqual([['p1', 'p2'], ['q1', 'q2'], ['solo']]);
  });

  it('treats directed graphs as weakly connected by default and strongly on demand', async () => {
    const nodes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
    const edges: CommunityGraphEdge[] = [
      { source: 'a', target: 'b', directed: true, weight: 1 },
      { source: 'b', target: 'c', directed: true, weight: 1 },
      { source: 'c', target: 'a', directed: true, weight: 1 },
      { source: 'c', target: 'd', directed: true, weight: 1 },
    ];

    const weak = await detect(nodes, edges, {
      algorithm: 'connected-components',
      directed: true,
    });
    expect(groups(weak)).toEqual([['a', 'b', 'c', 'd']]);

    const strong = await detect(nodes, edges, {
      algorithm: 'connected-components',
      directed: true,
      componentMode: 'strong',
    });
    expect(communityOf(strong, 'a')).toBe(communityOf(strong, 'c'));
    expect(communityOf(strong, 'd')).not.toBe(communityOf(strong, 'a'));
    expect(groups(strong)).toEqual([['a', 'b', 'c'], ['d']]);
  });

  it('sums parallel edges and keeps isolated nodes as singleton communities', async () => {
    const nodes = [{ id: 'x' }, { id: 'y' }, { id: 'z' }];
    const parallel: CommunityGraphEdge[] = [
      { id: 'e1', source: 'x', target: 'y', weight: 1, directed: false },
      { id: 'e2', source: 'x', target: 'y', weight: 1, directed: false },
    ];
    const combined: CommunityGraphEdge[] = [
      { id: 'e', source: 'x', target: 'y', weight: 2, directed: false },
    ];

    const fromParallel = await detect(nodes, parallel, {
      algorithm: 'louvain',
      seed: 3,
      useWeight: true,
    });
    const fromCombined = await detect(nodes, combined, {
      algorithm: 'louvain',
      seed: 3,
      useWeight: true,
    });
    expectSamePartition(fromParallel, fromCombined);
    expect(communityOf(fromParallel, 'z')).toBeDefined();
    expect(
      fromParallel.communities.find((community) =>
        community.memberNodeIds.includes('z'),
      )?.memberNodeIds,
    ).toEqual(['z']);
  });

  it('produces the same partition for the same seed regardless of insertion order', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 0, max: 10_000 }), async (seed) => {
        const reversedNodes = [...BARBELL_NODES].reverse();
        const reversedEdges = [...BARBELL_EDGES].reverse();
        const algorithms: CommunityDetectionAlgorithm[] = [
          'louvain',
          'label-propagation',
          'connected-components',
        ];
        for (const algorithm of algorithms) {
          const options = { algorithm, seed, directed: false };
          const first = await detect(BARBELL_NODES, BARBELL_EDGES, options);
          const second = await detect(BARBELL_NODES, BARBELL_EDGES, options);
          const shuffled = await detect(reversedNodes, reversedEdges, options);
          expectSamePartition(first, second);
          expectSamePartition(first, shuffled);
          expect(first.graphFingerprint).toBe(shuffled.graphFingerprint);
        }
      }),
      { numRuns: 15 },
    );
  });

  it('does not use coordinates or other extra node fields', async () => {
    const withCoordinates = BARBELL_NODES.map((node, index) => ({
      ...node,
      x: index * 100,
      y: -index,
    }));
    const resultPlain = await detect(BARBELL_NODES, BARBELL_EDGES, {
      algorithm: 'louvain',
      seed: 1,
    });
    const resultCoords = await detect(withCoordinates, BARBELL_EDGES, {
      algorithm: 'louvain',
      seed: 1,
    });
    expect(resultPlain.graphFingerprint).toBe(resultCoords.graphFingerprint);
    expectSamePartition(resultPlain, resultCoords);
    expect(Object.keys(withCoordinates[0] ?? {})).toEqual(
      expect.arrayContaining(['x', 'y']),
    );
  });

  it('does not mutate the input node and edge arrays', async () => {
    const nodes = BARBELL_NODES.map((node) => ({ ...node }));
    const edges = BARBELL_EDGES.map((edge) => ({ ...edge }));
    const beforeNodes = structuredClone(nodes);
    const beforeEdges = structuredClone(edges);

    await detect(nodes, edges, { algorithm: 'louvain', seed: 2 });

    expect(nodes).toEqual(beforeNodes);
    expect(edges).toEqual(beforeEdges);
  });

  it('returns empty communities for an empty graph', async () => {
    const result = await detect([], []);
    expect(result.communities).toEqual([]);
    expect(result.algorithm).toBe('louvain');
    expect(result.parameters).toMatchObject({
      algorithm: 'louvain',
      seed: 1,
      directed: false,
      useWeight: true,
    });
  });

  it('rejects an unknown algorithm', async () => {
    await expect(
      detect(BARBELL_NODES, BARBELL_EDGES, {
        algorithm: 'walktrap' as CommunityDetectionAlgorithm,
      }),
    ).rejects.toThrow(/Unknown community detection algorithm/);
  });
});
