import {
  KnowledgeGraphConfigurationError,
  type GraphStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import { createCommunityProvider } from '@caeher/knowledge-graph-provider-communities';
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

  it('names communities from distinctive keywords without an LLM', async () => {
    const graph = await graphWithCommunities();
    await graph.nodes.add({
      id: 'js1',
      type: 'technology',
      label: 'JavaScript runtime engine',
    });
    await graph.nodes.add({
      id: 'js2',
      type: 'technology',
      label: 'Node.js javascript runtime',
    });
    await graph.nodes.add({
      id: 'js3',
      type: 'technology',
      label: 'V8 javascript engine',
    });
    await graph.nodes.add({
      id: 'db1',
      type: 'technology',
      label: 'PostgreSQL database storage',
    });
    await graph.nodes.add({
      id: 'db2',
      type: 'technology',
      label: 'SQL database replica',
    });
    await graph.nodes.add({
      id: 'db3',
      type: 'technology',
      label: 'Relational database storage',
    });
    for (const [source, target] of [
      ['js1', 'js2'],
      ['js1', 'js3'],
      ['js2', 'js3'],
      ['db1', 'db2'],
      ['db1', 'db3'],
      ['db2', 'db3'],
      ['js1', 'db1'],
    ] as const) {
      await graph.edges.add({
        source,
        target,
        type: 'RELATED_TO',
        directed: false,
      });
    }

    const result = await graph.detectCommunities({
      algorithm: 'louvain',
      seed: 2,
      directed: false,
    });
    const labels = result.communities.map((community) => community.label ?? '');
    expect(labels.every((label) => label.length > 0)).toBe(true);
    const joined = labels.join(' ').toLowerCase();
    expect(joined).toMatch(/javascript|runtime|engine/);
    expect(joined).toMatch(/database|postgresql|storage/);
  });

  it('preserves ids of communities that barely change after adding a node', async () => {
    const graph = await graphWithCommunities();
    for (const id of ['a1', 'a2', 'a3', 'b1', 'b2', 'b3']) {
      await graph.nodes.add({ id, type: 'concept', label: id });
    }
    for (const [source, target] of [
      ['a1', 'a2'],
      ['a1', 'a3'],
      ['a2', 'a3'],
      ['b1', 'b2'],
      ['b1', 'b3'],
      ['b2', 'b3'],
      ['a1', 'b1'],
    ] as const) {
      await graph.edges.add({
        source,
        target,
        type: 'RELATED_TO',
        directed: false,
      });
    }

    const first = await graph.detectCommunities({
      algorithm: 'louvain',
      seed: 11,
      directed: false,
    });
    const bCommunity = first.communities.find((community) =>
      community.memberNodeIds.includes('b1'),
    );
    expect(bCommunity).toBeDefined();

    const detected = vi.fn();
    const updated = vi.fn();
    graph.events.on('community:detected', detected);
    graph.events.on('community:updated', updated);

    await graph.nodes.add({ id: 'a4', type: 'concept', label: 'a4' });
    await graph.edges.add({
      source: 'a1',
      target: 'a4',
      type: 'RELATED_TO',
      directed: false,
    });
    await graph.edges.add({
      source: 'a2',
      target: 'a4',
      type: 'RELATED_TO',
      directed: false,
    });
    await graph.edges.add({
      source: 'a3',
      target: 'a4',
      type: 'RELATED_TO',
      directed: false,
    });

    const second = await graph.detectCommunities({
      algorithm: 'louvain',
      seed: 11,
      directed: false,
    });
    const stillB = second.communities.find((community) =>
      community.memberNodeIds.includes('b1'),
    );
    expect(stillB?.id).toBe(bCommunity?.id);
    expect(updated).toHaveBeenCalled();
    expect(
      updated.mock.calls.some((call) => {
        const payload = call[0] as { community: { id: string } };
        return payload.community.id === stillB?.id;
      }),
    ).toBe(false);
  });

  it('does not emit community:updated when the partition is unchanged', async () => {
    const graph = await graphWithCommunities();
    await graph.nodes.add({ id: 'p1', type: 'concept', label: 'p1' });
    await graph.nodes.add({ id: 'p2', type: 'concept', label: 'p2' });
    await graph.edges.add({
      source: 'p1',
      target: 'p2',
      type: 'RELATED_TO',
      directed: false,
    });
    await graph.detectCommunities({
      algorithm: 'connected-components',
      directed: false,
    });

    const detected = vi.fn();
    const updated = vi.fn();
    graph.events.on('community:detected', detected);
    graph.events.on('community:updated', updated);
    await graph.detectCommunities({
      algorithm: 'connected-components',
      directed: false,
    });
    expect(detected).not.toHaveBeenCalled();
    expect(updated).not.toHaveBeenCalled();
  });

  it('keeps a manual name when communities are recalculated', async () => {
    const graph = await graphWithCommunities();
    await graph.nodes.add({ id: 'p1', type: 'concept', label: 'alpha term' });
    await graph.nodes.add({ id: 'p2', type: 'concept', label: 'alpha term' });
    await graph.edges.add({
      source: 'p1',
      target: 'p2',
      type: 'RELATED_TO',
      directed: false,
    });
    const first = await graph.detectCommunities({
      algorithm: 'connected-components',
      directed: false,
    });
    const community = first.communities[0]!;
    const storage = graph.requireProvider(
      'graph-storage',
    ) as GraphStorageProvider;
    const ctx = graph.createProcessingContext();
    const stored = await storage.getCommunities([community.id], ctx);
    const current = stored[0]!;
    await storage.upsertCommunities(
      [
        {
          id: current.id,
          label: 'Manual Cluster',
          memberNodeIds: current.memberNodeIds,
          properties: { ...current.properties, namingOrigin: 'manual' },
          metadata: { ...current.metadata, namingOrigin: 'manual' },
        },
      ],
      ctx,
    );

    const second = await graph.detectCommunities({
      algorithm: 'connected-components',
      directed: false,
    });
    expect(second.communities[0]?.id).toBe(community.id);
    expect(second.communities[0]?.label).toBe('Manual Cluster');
  });
});
