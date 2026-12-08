import {
  createDeterministicEmbeddingProvider,
  deriveEmbeddingCollectionName,
  type EntityProvider,
  type RelationshipProvider,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import {
  createKnowledgeGraph,
  type KnowledgeGraph,
} from '@caeher/knowledge-graph';
import { createMarkdownDocumentParserProvider } from '@caeher/knowledge-graph-provider-parser-markdown';
import { expect, it } from 'vitest';

import {
  createRelationshipProvider,
  createSemanticSimilarityRelationshipProvider,
} from '../src/index.js';

const TERMS = ['Laravel', 'Eloquent', 'PHP'];

const entities: EntityProvider = {
  name: 'terms',
  version: '1.0.0',
  kind: 'entity',
  execution: 'local',
  capabilities: ['dictionary'],
  extract: (input) =>
    Promise.resolve({
      documentId: input.documentId,
      chunkId: input.chunkId,
      mentions: TERMS.flatMap((term) => {
        const start = input.text.indexOf(term);
        return start < 0
          ? []
          : [
              {
                text: term,
                type: 'technology' as const,
                confidence: 1,
                range: { start, end: start + term.length },
                provider: 'terms',
                method: 'dictionary' as const,
              },
            ];
      }),
    }),
};

async function graphWith(
  ...providers: readonly RelationshipProvider[]
): Promise<KnowledgeGraph> {
  const graph = createKnowledgeGraph({ workspace: 'e2e' });
  const parser = createMarkdownDocumentParserProvider();
  graph.providers.register({
    kind: 'parser',
    name: parser.name,
    provider: parser,
  });
  graph.providers.register({
    kind: 'entity',
    name: entities.name,
    provider: entities,
  });
  for (const provider of providers) {
    graph.providers.register({
      kind: 'relationship',
      name: provider.name,
      provider,
    });
  }
  await graph.initialize();
  return graph;
}

const ingest = (graph: KnowledgeGraph, id: string, content: string) =>
  graph.ingest({ id, type: 'markdown', content, title: id });

it('materializa secciones, etiquetas y enlaces sin depender del orden', async () => {
  const graph = await graphWith(createRelationshipProvider({ structural: {} }));
  await ingest(graph, 'alpha', '# Alpha\n\nVer [[Beta]] y #tema/sub.');
  expect((await graph.build()).pipeline.errors).toEqual([]);
  const first = await graph.snapshot();
  const types = new Set(first.nodes.map((node) => node.type));
  expect(types).toContain('section');
  expect(types).toContain('tag');
  expect(
    first.nodes.filter((node) => node.properties['pending'] === true),
  ).toHaveLength(1);

  await ingest(graph, 'beta', '# Beta\n\nTexto.');
  await graph.build();
  const second = await graph.snapshot();
  const beta = second.nodes.find(
    (node) => node.type === 'document' && node.label === 'beta',
  );
  expect(second.nodes.some((node) => node.properties['pending'] === true)).toBe(
    false,
  );
  expect(
    second.edges.filter((edge) => edge.type === 'REFERENCES'),
  ).toMatchObject([{ target: beta!.id }]);
  const [backlink] = await graph.backlinks(beta!.id);
  expect(backlink?.fragment).toContain('Beta');
  expect(await graph.build()).toMatchObject({
    nodesUpserted: 0,
    edgesUpserted: 0,
  });
});

it('calcula la co-ocurrencia sobre el corpus actual', async () => {
  const run = async (documents: readonly (readonly [string, string])[]) => {
    const graph = await graphWith(
      createRelationshipProvider({ cooccurrence: { minNpmi: -1 } }),
    );
    for (const [id, text] of documents) {
      await ingest(graph, id, text);
      await graph.build();
    }
    const { edges } = await graph.snapshot();
    return edges
      .filter((edge) => edge.type === 'CO_OCCURS_WITH')
      .map(({ id, weight, confidence }) => ({ id, weight, confidence }))
      .sort((left, right) => (left.id < right.id ? -1 : 1));
  };
  const documents = [
    ['a', 'Laravel y Eloquent'],
    ['b', 'Laravel y PHP'],
    ['c', 'Nada'],
  ] as const;
  const forward = await run(documents);
  expect(forward).toHaveLength(2);
  expect(await run([...documents].reverse())).toEqual(forward);
});

it('aplica umbrales y poda del motor en la construcción', async () => {
  const graph = createKnowledgeGraph({
    workspace: 'engine',
    pipeline: {
      relationships: { pruning: { maxPerNodeByType: { CO_OCCURS_WITH: 1 } } },
    },
    providers: {
      entity: entities,
      relationship: createRelationshipProvider({
        cooccurrence: { minNpmi: -1 },
      }),
    },
  });
  await ingest(graph, 'a', 'Laravel, Eloquent y PHP');
  await graph.build();
  const { edges } = await graph.snapshot();
  expect(
    edges.filter((edge) => edge.type === 'CO_OCCURS_WITH').length,
  ).toBeLessThan(3);
});

it('compara documentos tras indexar y olvida los eliminados', async () => {
  const graph = await graphWith();
  const embedding = createDeterministicEmbeddingProvider({
    name: 'demo',
    space: { model: 'demo', dimensions: 8, normalization: 'l2' },
  });
  graph.providers.register({
    kind: 'embedding',
    name: 'demo',
    provider: embedding,
  });
  const similarity = createSemanticSimilarityRelationshipProvider({
    vectorStorage: graph.requireProvider(
      'vector-storage',
    ) as VectorStorageProvider,
    collection: deriveEmbeddingCollectionName(embedding.embeddingVectorSpace),
    minScore: 0.99,
  });
  graph.providers.register({
    kind: 'relationship',
    name: similarity.name,
    provider: similarity,
  });
  await ingest(graph, 'a', 'mismo texto');
  await ingest(graph, 'b', 'mismo texto');
  const report = await graph.build();
  expect(report.pipeline.errors).toEqual([]);
  const similar = async () =>
    (await graph.snapshot()).edges.filter((edge) => edge.type === 'SIMILAR_TO');
  const [edge] = await similar();
  expect(edge?.metadata['relationshipEvidence']).toEqual(
    expect.arrayContaining([expect.objectContaining({ model: 'demo' })]),
  );

  await ingest(graph, 'b', 'algo completamente distinto');
  await graph.build();
  expect(await similar()).toEqual([]);
});
