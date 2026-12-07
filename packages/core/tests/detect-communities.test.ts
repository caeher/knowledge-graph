import {
  KnowledgeGraphConfigurationError,
  type GraphStorageProvider,
} from '@knowledge-graph/contracts';
import { createCommunityProvider } from '@knowledge-graph/provider-communities';
import { describe, expect, it, vi } from 'vitest';

import { createKnowledgeGraph } from '../src/index.js';

async function graphWithCommunities() {
  const graph = createKnowledgeGraph({
    providers: {
      community: createCommunityProvider(),
    },
  });
  await graph.initialize();
  return graph;
}

describe('graph.detectCommunities', () => {
  it('requires a registered community provider', async () => {
    const graph = createKnowledgeGraph();
    await graph.initialize();
    await expect(graph.detectCommunities()).rejects.toThrow(
      KnowledgeGraphConfigurationError,
    );
  });

  it('persists the partition and emits community:detected without using coordinates', async () => {
    const graph = await graphWithCommunities();
    const detected = vi.fn();
    graph.events.on('community:detected', detected);

    await graph.nodes.add({
      id: 'a1',
      type: 'concept',
      label: 'A1',
      properties: { x: 0, y: 0 },
    });
    await graph.nodes.add({
      id: 'a2',
      type: 'concept',
      label: 'A2',
      properties: { x: 50, y: 0 },
    });
    await graph.nodes.add({
      id: 'a3',
      type: 'concept',
      label: 'A3',
      properties: { x: 0, y: 50 },
    });
    await graph.nodes.add({
      id: 'b1',
      type: 'concept',
      label: 'B1',
      properties: { x: 900, y: 900 },
    });
    await graph.nodes.add({
      id: 'b2',
      type: 'concept',
      label: 'B2',
      properties: { x: 950, y: 900 },
    });
    await graph.nodes.add({
      id: 'b3',
      type: 'concept',
      label: 'B3',
      properties: { x: 900, y: 950 },
    });

    await graph.edges.add({
      source: 'a1',
      target: 'a2',
      type: 'RELATED_TO',
      directed: false,
    });
    await graph.edges.add({
      source: 'a1',
      target: 'a3',
      type: 'RELATED_TO',
      directed: false,
    });
    await graph.edges.add({
      source: 'a2',
      target: 'a3',
      type: 'RELATED_TO',
      directed: false,
    });
    await graph.edges.add({
      source: 'b1',
      target: 'b2',
      type: 'RELATED_TO',
      directed: false,
    });
    await graph.edges.add({
      source: 'b1',
      target: 'b3',
      type: 'RELATED_TO',
      directed: false,
    });
    await graph.edges.add({
      source: 'b2',
      target: 'b3',
      type: 'RELATED_TO',
      directed: false,
    });
    await graph.edges.add({
      source: 'a1',
      target: 'b1',
      type: 'RELATED_TO',
      directed: false,
    });

    const result = await graph.detectCommunities({
      algorithm: 'louvain',
      seed: 11,
      directed: false,
    });

    expect(result.communities).toHaveLength(2);
    expect(detected).toHaveBeenCalledTimes(2);

    const storage = graph.requireProvider(
      'graph-storage',
    ) as GraphStorageProvider;
    const stored = await storage.listCommunities(
      { limit: 10 },
      graph.createProcessingContext(),
    );
    expect(stored.items).toHaveLength(2);

    const memberSets = stored.items
      .map((community) => [...community.memberNodeIds].sort())
      .sort((left, right) => (left[0] ?? '').localeCompare(right[0] ?? ''));
    expect(memberSets).toEqual([
      ['a1', 'a2', 'a3'],
      ['b1', 'b2', 'b3'],
    ]);

    const payload = detected.mock.calls[0]?.[0] as
      { community: { memberNodeIds: readonly string[] } } | undefined;
    expect(payload?.community.memberNodeIds.length).toBeGreaterThan(0);
  });

  it('is stable for the same seed when nodes are inserted in reverse order', async () => {
    const first = await graphWithCommunities();
    const second = await graphWithCommunities();
    const forward = ['p1', 'p2', 'q1', 'q2', 'solo'] as const;
    const reverse = [...forward].reverse();

    for (const id of forward) {
      await first.nodes.add({ id, type: 'concept', label: id });
    }
    await first.edges.add({
      source: 'p1',
      target: 'p2',
      type: 'RELATED_TO',
      directed: false,
    });
    await first.edges.add({
      source: 'q1',
      target: 'q2',
      type: 'RELATED_TO',
      directed: false,
    });

    for (const id of reverse) {
      await second.nodes.add({ id, type: 'concept', label: id });
    }
    await second.edges.add({
      source: 'q1',
      target: 'q2',
      type: 'RELATED_TO',
      directed: false,
    });
    await second.edges.add({
      source: 'p1',
      target: 'p2',
      type: 'RELATED_TO',
      directed: false,
    });

    const options = {
      algorithm: 'connected-components' as const,
      seed: 4,
      directed: false,
    };
    const a = await first.detectCommunities(options);
    const b = await second.detectCommunities(options);
    expect(a.graphFingerprint).toBe(b.graphFingerprint);
    expect(
      a.communities.map((community) => [...community.memberNodeIds].sort()),
    ).toEqual(
      b.communities.map((community) => [...community.memberNodeIds].sort()),
    );
  });
});
