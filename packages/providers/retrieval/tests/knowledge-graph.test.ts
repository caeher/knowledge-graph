import { createDeterministicEmbeddingProvider } from '@caeher/knowledge-graph-contracts';
import { createKnowledgeGraph } from '@caeher/knowledge-graph';
import { createAnalyticsProvider } from '@caeher/knowledge-graph-provider-analytics';
import { createDictionaryEntityProvider } from '@caeher/knowledge-graph-provider-entities';
import {
  createInMemoryGraphStorage,
  createInMemoryVectorStorage,
} from '@caeher/knowledge-graph-storage-memory';
import { describe, expect, it } from 'vitest';

import { createRetrievalProvider } from '../src/index.js';

const DOCUMENTS = {
  public: 'Ada Lovelace trabajó con Babbage en la máquina analítica.',
  other: 'Babbage diseñó también la máquina diferencial.',
  secret: 'Babbage guardaba la clave 4721 en un cajón junto a Turing.',
};

async function buildGraph() {
  const graph = createKnowledgeGraph({
    workspace: `retrieve-${crypto.randomUUID()}`,
    providers: {
      storage: createInMemoryGraphStorage(),
      vectors: createInMemoryVectorStorage(),
      embedding: createDeterministicEmbeddingProvider({
        space: { model: 'local', dimensions: 16, normalization: 'unit' },
      }),
      entity: createDictionaryEntityProvider({
        entries: ['Ada Lovelace', 'Babbage', 'Turing'].map((canonical) => ({
          canonical,
          terms: [canonical],
          type: 'person',
        })),
      }),
      analytics: createAnalyticsProvider(),
      retrieval: createRetrievalProvider(),
    },
  });
  await graph.ingest(
    Object.entries(DOCUMENTS).map(([name, content]) => ({
      content,
      origin: { uri: `memory://${name}` },
    })),
  );
  await graph.build();
  const documents = await graph.query().nodes({ type: 'document' }).execute();
  for (const document of documents.nodes) {
    await graph.nodes.update(document.id, {
      metadata: {
        tenant: document.content === DOCUMENTS.secret ? 'other' : 'acme',
      },
    });
  }
  return graph;
}

describe('graph.retrieve', () => {
  it('reaches other documents through shared entities and cites them', async () => {
    const graph = await buildGraph();
    const result = await graph.retrieve('¿Quién fue Babbage?', {
      mode: 'graph',
    });
    expect(result.chunks.map((chunk) => chunk.text).sort()).toEqual(
      Object.values(DOCUMENTS).sort(),
    );
    for (const chunk of result.chunks) {
      const document = await graph.nodes.get(chunk.citation.documentId);
      const { start, end } = chunk.citation.textRange;
      expect(document?.content?.slice(start, end)).toBe(chunk.text);
    }
    expect(result.entities.map((entity) => entity.label)).toContain('Babbage');
  });

  it.each(['hybrid', 'vector', 'text', 'graph'] as const)(
    'applies access metadata in %s mode',
    async (mode) => {
      const graph = await buildGraph();
      const result = await graph.retrieve('Babbage clave máquina Turing', {
        mode,
        metadata: { tenant: 'acme' },
        graphExpansionDepth: 3,
      });
      expect(result.chunks.length).toBeGreaterThan(0);
      expect(JSON.stringify(result)).not.toMatch(/4721|Turing"/);
      const documents = new Set(result.evidence.map((item) => item.documentId));
      for (const id of documents) {
        const node = await graph.nodes.get(id);
        expect(node?.metadata['tenant']).toBe('acme');
      }
    },
  );

  it('gives forbidden chunks no place in topK', async () => {
    const graph = await buildGraph();
    const result = await graph.retrieve(DOCUMENTS.secret, {
      mode: 'text',
      topK: 1,
      metadata: { tenant: 'acme' },
    });
    expect(result.chunks).toHaveLength(1);
  });

  it('keeps chunks, entities and relations within the budget', async () => {
    const graph = await buildGraph();
    for (const tokenBudget of [0, 5, 20, 60]) {
      const result = await graph.retrieve('Babbage', { tokenBudget });
      expect(result.tokenCount).toBeLessThanOrEqual(tokenBudget);
      const text = [
        ...result.chunks.map((chunk) => chunk.text),
        ...result.entities.map((entity) => entity.label),
      ].join('');
      expect(text.length / 4).toBeLessThanOrEqual(tokenBudget);
    }
  });
});

describe('graph.query and graph.analyze', () => {
  it('searches by meaning through the registered providers', async () => {
    const graph = await buildGraph();
    const result = await graph
      .query()
      .semantic(DOCUMENTS.other, { topK: 1 })
      .execute();
    expect(result.nodes[0]?.content).toBe(DOCUMENTS.other);
  });

  it('stores metrics apart from properties and keeps them after a rebuild', async () => {
    const graph = await buildGraph();
    const before = await graph.query().execute();
    const { graphFingerprint } = await graph.analyze({
      metrics: [{ algorithm: 'pagerank' }],
    });
    const after = await graph.query().execute();
    expect(after.nodes.map((node) => node.properties)).toEqual(
      before.nodes.map((node) => node.properties),
    );
    expect(after.nodes[0]?.metadata['analytics']).toMatchObject({
      pagerank: { graphFingerprint, algorithmVersion: expect.any(String) },
    });
    await graph.build();
    const top = await graph
      .query()
      .nodes({ type: 'person' })
      .orderBy({ field: { metric: 'pagerank' }, direction: 'desc' })
      .first();
    expect(top?.label).toBe('Babbage');
    expect(top?.metadata['analytics']).toBeDefined();
  });
});
