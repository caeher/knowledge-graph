import {
  KnowledgeGraphConfigurationError,
  type AnalyticsProvider,
} from '@caeher/knowledge-graph-contracts';
import {
  normalizeCommunityInput,
  normalizeEdgeInput,
  normalizeNodeInput,
} from '@caeher/knowledge-graph-graph-model';
import { createInMemoryGraphStorage } from '@caeher/knowledge-graph-storage-memory';
import { createTestProcessingContext } from '@caeher/knowledge-graph-testing';
import { describe, expect, it } from 'vitest';

import {
  createGraphQueryEngine,
  createStorageGraphQuerySource,
} from '../src/index.js';

function testAnalyticsProvider(): AnalyticsProvider {
  return {
    name: 'test-analytics',
    version: '1.0.0',
    kind: 'analytics',
    capabilities: [
      'degree',
      'pagerank',
      'betweenness',
      'betweenness-sampling',
      'closeness',
      'eigenvector',
    ],
    execution: 'local',
    async run(input) {
      const metric = input.metrics[0]?.algorithm ?? 'pagerank';
      const degree = new Map<string, number>();
      for (const node of input.nodes) {
        degree.set(node.id, 0);
      }
      for (const edge of input.edges) {
        degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1);
        degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1);
      }
      return {
        graphFingerprint: 'test',
        nodeAnnotations: input.nodes.map((node) => ({
          nodeId: node.id,
          metric,
          value: degree.get(node.id) ?? 0,
          algorithmVersion: '1.0.0',
          parameters: {},
          graphFingerprint: 'test',
        })),
        edgeAnnotations: [],
        globalAnnotations: [],
      };
    },
  };
}

async function seedIntelligence(workspace: string) {
  const storage = createInMemoryGraphStorage();
  const ctx = createTestProcessingContext(workspace);
  await storage.upsertNodes(
    [
      normalizeNodeInput({
        id: 'a',
        type: 'concept',
        label: 'A',
        provenance: [
          { origin: 'explicit', provider: 'manual', documentId: 'doc-1' },
        ],
      }),
      normalizeNodeInput({
        id: 'b',
        type: 'concept',
        label: 'B',
        provenance: [
          { origin: 'extracted', provider: 'parser', documentId: 'doc-1' },
        ],
      }),
      normalizeNodeInput({
        id: 'c',
        type: 'concept',
        label: 'C',
        provenance: [
          { origin: 'inferred', provider: 'llm', documentId: 'doc-2' },
        ],
      }),
    ],
    ctx,
  );
  await storage.upsertEdges(
    [
      normalizeEdgeInput({
        id: 'e-ab',
        source: 'a',
        target: 'b',
        type: 'RELATED_TO',
        provenance: [{ origin: 'explicit', provider: 'manual' }],
      }),
      normalizeEdgeInput({
        id: 'e-bc',
        source: 'b',
        target: 'c',
        type: 'RELATED_TO',
        provenance: [{ origin: 'inferred', provider: 'llm' }],
      }),
    ],
    ctx,
  );
  await storage.upsertCommunities(
    [
      normalizeCommunityInput({
        id: 'comm-ab',
        label: 'AB',
        memberNodeIds: ['a', 'b'],
      }),
    ],
    ctx,
  );
  return { storage, ctx };
}

describe('fluent path, community, metrics and subgraph', () => {
  it('resuelve una ruta con restricciones de tipo y longitud', async () => {
    const { storage, ctx } = await seedIntelligence(
      `qe-path-${crypto.randomUUID()}`,
    );
    const engine = createGraphQueryEngine(
      createStorageGraphQuerySource({ storage, ctx }),
    );
    const result = await engine
      .query()
      .path({
        from: 'a',
        to: 'c',
        maxLength: 3,
        relationshipTypes: ['RELATED_TO'],
      })
      .execute();
    expect(result.nodes.map((node) => node.id)).toEqual(['a', 'b', 'c']);
    expect(result.edges.map((edge) => edge.id).sort()).toEqual([
      'e-ab',
      'e-bc',
    ]);

    const tooShort = await engine
      .query()
      .path({ from: 'a', to: 'c', maxLength: 1 })
      .execute();
    expect(tooShort.nodes).toEqual([]);
  });

  it('filtra por comunidad y exporta un subgrafo paginable', async () => {
    const { storage, ctx } = await seedIntelligence(
      `qe-comm-${crypto.randomUUID()}`,
    );
    const engine = createGraphQueryEngine(
      createStorageGraphQuerySource({ storage, ctx }),
    );
    const query = engine.query().community('comm-ab').limit(1);
    expect(query.definition.communityId).toBe('comm-ab');
    const page = await query.execute();
    expect(page.nodes).toHaveLength(1);
    expect(page.nextCursor).toBeDefined();

    expect(() => JSON.stringify(query.definition)).not.toThrow();
    const snapshot = await engine.query().community('comm-ab').asSubgraph();
    expect(snapshot.nodes.map((node) => node.id).sort()).toEqual(['a', 'b']);
    expect(snapshot.edges.map((edge) => edge.id)).toEqual(['e-ab']);
    expect(snapshot.communities[0]?.id).toBe('comm-ab');
  });

  it('pide solo lo verificado o explícito y excluye lo inferido', async () => {
    const { storage, ctx } = await seedIntelligence(
      `qe-ev-${crypto.randomUUID()}`,
    );
    const engine = createGraphQueryEngine(
      createStorageGraphQuerySource({ storage, ctx }),
    );
    const verified = await engine.query().verified().execute();
    expect(verified.nodes.map((node) => node.id).sort()).toEqual(['a', 'b']);
    expect(verified.nodes.some((node) => node.id === 'c')).toBe(false);

    const byDoc = await engine
      .query()
      .evidence({ documentId: 'doc-1', provider: 'manual' })
      .execute();
    expect(byDoc.nodes.map((node) => node.id)).toEqual(['a']);

    const explicit = await engine
      .query()
      .evidence({ origin: 'explicit' })
      .execute();
    expect(explicit.nodes.map((node) => node.id)).toEqual(['a']);
  });

  it('ordena por PageRank con el provider de analytics y falla si no está calculado', async () => {
    const { storage, ctx } = await seedIntelligence(
      `qe-met-${crypto.randomUUID()}`,
    );
    const without = createGraphQueryEngine(
      createStorageGraphQuerySource({ storage, ctx }),
    );
    await expect(
      without
        .query()
        .orderBy({ field: { metric: 'pagerank' }, direction: 'desc' })
        .execute(),
    ).rejects.toBeInstanceOf(KnowledgeGraphConfigurationError);
    await expect(
      without.query().metric({ metric: 'pagerank', min: 0 }).execute(),
    ).rejects.toThrow(/has not been calculated/);

    const engine = createGraphQueryEngine(
      createStorageGraphQuerySource({ storage, ctx }),
      {
        analytics: testAnalyticsProvider(),
        analyticsCtx: ctx,
      },
    );
    const ranked = await engine
      .query()
      .orderBy({ field: { metric: 'pagerank' }, direction: 'desc' })
      .limit(2)
      .execute();
    expect(ranked.nodes.length).toBe(2);
    expect(ranked.nextCursor).toBeDefined();
    expect(
      JSON.parse(
        JSON.stringify(
          engine.query().orderBy({
            field: { metric: 'pagerank' },
            direction: 'desc',
          }).definition,
        ),
      ).orderBy[0].field.metric,
    ).toBe('pagerank');
  });

  it('proyecta campos y agrega, y la consulta sigue siendo serializable', async () => {
    const { storage, ctx } = await seedIntelligence(
      `qe-proj-${crypto.randomUUID()}`,
    );
    const engine = createGraphQueryEngine(
      createStorageGraphQuerySource({ storage, ctx }),
    );
    const query = engine
      .query()
      .nodes({ type: 'concept' })
      .project(['id', 'label'])
      .aggregate({ count: true, by: 'type' })
      .limit(10);
    expect(query.definition.project).toEqual(['id', 'label']);
    expect(query.definition.aggregate).toEqual({ count: true, by: 'type' });
    const result = await query.execute();
    expect(result.aggregates?.count).toBe(3);
    expect(result.aggregates?.by?.['concept']).toBe(3);
    expect(result.projection?.[0]).toEqual(
      expect.objectContaining({
        id: expect.any(String),
        label: expect.any(String),
      }),
    );
    expect(result.projection?.[0]).not.toHaveProperty('type');
  });

  it('ordena por una métrica ya anotada en metadata', async () => {
    const storage = createInMemoryGraphStorage();
    const ctx = createTestProcessingContext(`qe-ann-${crypto.randomUUID()}`);
    await storage.upsertNodes(
      [
        normalizeNodeInput({
          id: 'low',
          type: 'concept',
          label: 'Low',
          metadata: { analytics: { pagerank: 0.1 } },
        }),
        normalizeNodeInput({
          id: 'high',
          type: 'concept',
          label: 'High',
          metadata: { analytics: { pagerank: 0.9 } },
        }),
      ],
      ctx,
    );
    const engine = createGraphQueryEngine(
      createStorageGraphQuerySource({ storage, ctx }),
    );
    const result = await engine
      .query()
      .orderBy({ field: { metric: 'pagerank' }, direction: 'desc' })
      .execute();
    expect(result.nodes.map((node) => node.id)).toEqual(['high', 'low']);
  });
});
