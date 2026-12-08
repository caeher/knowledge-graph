import type {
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

const BARBELL_A = ['a1', 'a2', 'a3', 'a4'] as const;
const BARBELL_B = ['b1', 'b2', 'b3', 'b4'] as const;
const BARBELL_NODES: CommunityGraphNode[] = [...BARBELL_A, ...BARBELL_B].map(
  (id) => ({ id }),
);
const BARBELL_EDGES: CommunityGraphEdge[] = [
  ...cliqueEdges(BARBELL_A, 'a'),
  ...cliqueEdges(BARBELL_B, 'b'),
  { id: 'bridge', source: 'a1', target: 'b1', weight: 1, directed: false },
];

function coarsest(result: CommunityDetectionResult): string[][] {
  return result.communities
    .filter((community) => community.parentId === undefined)
    .map((community) =>
      [...community.memberNodeIds].sort((a, b) => a.localeCompare(b)),
    )
    .sort((left, right) => (left[0] ?? '').localeCompare(right[0] ?? ''));
}

function isInducedConnected(
  members: readonly string[],
  edges: readonly CommunityGraphEdge[],
): boolean {
  if (members.length <= 1) {
    return true;
  }
  const allowed = new Set(members);
  const adjacency = new Map<string, Set<string>>();
  for (const id of members) {
    adjacency.set(id, new Set());
  }
  for (const edge of edges) {
    if (!allowed.has(edge.source) || !allowed.has(edge.target)) {
      continue;
    }
    adjacency.get(edge.source)?.add(edge.target);
    adjacency.get(edge.target)?.add(edge.source);
  }
  const start = members[0]!;
  const visited = new Set<string>([start]);
  const queue = [start];
  let head = 0;
  while (head < queue.length) {
    const current = queue[head]!;
    head += 1;
    for (const neighbor of adjacency.get(current) ?? []) {
      if (visited.has(neighbor)) {
        continue;
      }
      visited.add(neighbor);
      queue.push(neighbor);
    }
  }
  return visited.size === members.length;
}

/** Independent Newman modularity on the undirected projection. */
function referenceModularity(
  nodes: readonly CommunityGraphNode[],
  edges: readonly CommunityGraphEdge[],
  partition: readonly string[][],
  resolution = 1,
): number {
  const communityOf = new Map<string, number>();
  for (const [index, members] of partition.entries()) {
    for (const member of members) {
      communityOf.set(member, index);
    }
  }
  const adjacency = new Map<string, Map<string, number>>();
  const degree = new Map<string, number>();
  for (const node of nodes) {
    adjacency.set(node.id, new Map());
    degree.set(node.id, 0);
  }
  for (const edge of edges) {
    const weight =
      edge.weight !== undefined && Number.isFinite(edge.weight)
        ? edge.weight
        : 1;
    const add = (from: string, to: string) => {
      const bucket = adjacency.get(from);
      if (bucket === undefined) {
        return;
      }
      bucket.set(to, (bucket.get(to) ?? 0) + weight);
      degree.set(from, (degree.get(from) ?? 0) + weight);
    };
    add(edge.source, edge.target);
    if (edge.source !== edge.target) {
      add(edge.target, edge.source);
    }
  }
  let twoM = 0;
  for (const value of degree.values()) {
    twoM += value;
  }
  if (twoM === 0) {
    return 0;
  }
  let quality = 0;
  for (const left of nodes) {
    for (const right of nodes) {
      if (communityOf.get(left.id) !== communityOf.get(right.id)) {
        continue;
      }
      const coupled = adjacency.get(left.id)?.get(right.id) ?? 0;
      quality +=
        coupled -
        (resolution *
          (degree.get(left.id) ?? 0) *
          (degree.get(right.id) ?? 0)) /
          twoM;
    }
  }
  return quality / twoM;
}

/** Club de kárate de Zachary; su modularidad máxima es 0,4198. */
const KARATE: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 17, 19, 21, 31],
  [1, 2, 3, 7, 13, 17, 19, 21, 30],
  [2, 3, 7, 8, 9, 13, 27, 28, 32],
  [3, 7, 12, 13],
  [4, 6, 10],
  [5, 6, 10, 16],
  [6, 16],
  [8, 30, 32, 33],
  [9, 33],
  [13, 33],
  [14, 32, 33],
  [15, 32, 33],
  [18, 32, 33],
  [19, 33],
  [20, 32, 33],
  [22, 32, 33],
  [23, 25, 27, 29, 32, 33],
  [24, 25, 27, 31],
  [25, 31],
  [26, 29, 33],
  [27, 33],
  [28, 31, 33],
  [29, 32, 33],
  [30, 32, 33],
  [31, 32, 33],
  [32, 33],
];

describe('leiden and girvan-newman', () => {
  it('replaces Louvain by changing only the algorithm option', async () => {
    const shared = {
      nodes: BARBELL_NODES,
      edges: BARBELL_EDGES,
      options: { seed: 7, directed: false as const },
    };
    const louvain = await provider.detect(
      { ...shared, options: { ...shared.options, algorithm: 'louvain' } },
      ctx,
    );
    const leiden = await provider.detect(
      { ...shared, options: { ...shared.options, algorithm: 'leiden' } },
      ctx,
    );
    expect(louvain.algorithm).toBe('louvain');
    expect(leiden.algorithm).toBe('leiden');
    expect(leiden.parameters['qualityFunction']).toBe('modularity');
    expect(coarsest(leiden)).toEqual([
      ['a1', 'a2', 'a3', 'a4'],
      ['b1', 'b2', 'b3', 'b4'],
    ]);
  });

  it('compares Leiden modularity with an independent Newman reference', async () => {
    const result = await provider.detect(
      {
        nodes: BARBELL_NODES,
        edges: BARBELL_EDGES,
        options: { algorithm: 'leiden', seed: 3, directed: false },
      },
      ctx,
    );
    const partition = coarsest(result);
    const reference = referenceModularity(
      BARBELL_NODES,
      BARBELL_EDGES,
      partition,
    );
    expect(result.modularity).toBeDefined();
    expect(result.modularity).toBeCloseTo(reference, 10);
    expect(result.modularity ?? 0).toBeGreaterThan(0.4);
  });

  it('keeps every Leiden community internally connected', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 20_000 }),
        fc.constantFrom('modularity' as const, 'cpm' as const),
        fc.array(
          fc.record({
            source: fc.integer({ min: 0, max: 6 }),
            target: fc.integer({ min: 0, max: 6 }),
          }),
          { maxLength: 16 },
        ),
        async (seed, qualityFunction, rawEdges) => {
          const nodes = Array.from({ length: 7 }, (_, index) => ({
            id: `n${String(index)}`,
          }));
          const edges: CommunityGraphEdge[] = rawEdges.map((edge, index) => ({
            id: `e${String(index)}`,
            source: `n${String(edge.source)}`,
            target: `n${String(edge.target)}`,
            weight: 1,
            directed: false,
          }));
          const result = await provider.detect(
            {
              nodes,
              edges,
              options: {
                algorithm: 'leiden',
                qualityFunction,
                seed,
                directed: false,
              },
            },
            ctx,
          );
          for (const community of result.communities) {
            expect(isInducedConnected(community.memberNodeIds, edges)).toBe(
              true,
            );
          }
        },
      ),
      { numRuns: 30 },
    );
  });

  it('records a nested hierarchy with parentId across Leiden levels', async () => {
    const result = await provider.detect(
      {
        nodes: BARBELL_NODES,
        edges: BARBELL_EDGES,
        options: { algorithm: 'leiden', seed: 1, directed: false },
      },
      ctx,
    );
    const levels = new Set(
      result.communities.map((community) => community.level ?? 0),
    );
    expect(levels.size).toBeGreaterThanOrEqual(1);
    for (const community of result.communities) {
      if (community.parentId === undefined) {
        continue;
      }
      const parent = result.communities.find(
        (candidate) => candidate.id === community.parentId,
      );
      expect(parent).toBeDefined();
      for (const member of community.memberNodeIds) {
        expect(parent?.memberNodeIds).toContain(member);
      }
    }
  });

  it('requires an explicit maxCommunities limit for Girvan-Newman', async () => {
    await expect(
      provider.detect(
        {
          nodes: BARBELL_NODES,
          edges: BARBELL_EDGES,
          options: { algorithm: 'girvan-newman' },
        },
        ctx,
      ),
    ).rejects.toThrow(/maxCommunities/);
  });

  it('cuts the barbell bridge with Girvan-Newman at maxCommunities=2', async () => {
    const result = await provider.detect(
      {
        nodes: BARBELL_NODES,
        edges: BARBELL_EDGES,
        options: {
          algorithm: 'girvan-newman',
          maxCommunities: 2,
          directed: false,
        },
      },
      ctx,
    );
    expect(coarsest(result)).toEqual([
      ['a1', 'a2', 'a3', 'a4'],
      ['b1', 'b2', 'b3', 'b4'],
    ]);
  });

  it('rejects graphs above the Girvan-Newman size limit', async () => {
    await expect(
      provider.detect(
        {
          nodes: BARBELL_NODES,
          edges: BARBELL_EDGES,
          options: {
            algorithm: 'girvan-newman',
            maxCommunities: 2,
            maxNodes: 5,
          },
        },
        ctx,
      ),
    ).rejects.toThrow(/maxNodes/);
  });

  it('optimises CPM with original node sizes after aggregating', async () => {
    const cliques = Array.from({ length: 6 }, (_, clique) =>
      Array.from(
        { length: 5 },
        (_, node) => `c${String(clique)}-${String(node)}`,
      ),
    );
    const edges = cliques.flatMap((members, index) => [
      ...cliqueEdges(members, `k${String(index)}`),
      {
        id: `ring-${String(index)}`,
        source: members[0]!,
        target: cliques[(index + 1) % cliques.length]![1]!,
        directed: false,
      },
    ]);
    for (const seed of [1, 2, 3]) {
      const result = await provider.detect(
        {
          nodes: cliques.flat().map((id) => ({ id })),
          edges,
          options: {
            algorithm: 'leiden',
            qualityFunction: 'cpm',
            resolution: 0.5,
            seed,
          },
        },
        ctx,
      );
      expect(coarsest(result)).toEqual(cliques);
    }
  });

  it('reaches the known modularity optimum of the karate club', async () => {
    const result = await provider.detect(
      {
        nodes: Array.from({ length: 34 }, (_, id) => ({ id: String(id) })),
        edges: KARATE.flatMap(([source, ...targets]) =>
          targets.map((target) => ({
            source: String(source),
            target: String(target),
            directed: false,
          })),
        ),
        options: { algorithm: 'leiden' },
      },
      ctx,
    );
    expect(result.modularity).toBeGreaterThan(0.415);
    expect(result.modularity).toBeLessThan(0.4199);
  });
});
