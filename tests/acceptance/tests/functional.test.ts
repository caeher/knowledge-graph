// @vitest-environment jsdom
import { createCytoscapeAdapter } from '@caeher/knowledge-graph-adapter-cytoscape';
import {
  createD3Adapter,
  type D3GraphData,
} from '@caeher/knowledge-graph-adapter-d3';
import { createReactFlowAdapter } from '@caeher/knowledge-graph-adapter-react-flow';
import type { EntityProvider } from '@caeher/knowledge-graph-contracts';
import { createKnowledgeGraph } from '@caeher/knowledge-graph';
import { createGraphView } from '@caeher/knowledge-graph-graph-view';
import { createBasicLayoutProvider } from '@caeher/knowledge-graph-layout-basic';
import { createDictionaryEntityProvider } from '@caeher/knowledge-graph-provider-entities';
import { createMarkdownDocumentParserProvider } from '@caeher/knowledge-graph-provider-parser-markdown';
import { createStructuralRelationshipProvider } from '@caeher/knowledge-graph-provider-relationships';
import { createSqliteGraphStorage } from '@caeher/knowledge-graph-storage-sqlite';
import cytoscape from 'cytoscape';
import { describe, expect, it } from 'vitest';

const NOTES = [
  { id: 'ada', content: '# Ada\n\nAda trabajó con [[babbage]].' },
  { id: 'babbage', content: '# Babbage\n\nDiseñó la máquina analítica.' },
] as const;

describe('el core sin providers externos', () => {
  it('construye un grafo a mano y lo consulta', async () => {
    await using graph = createKnowledgeGraph();
    await graph.nodes.addMany([
      { id: 'a', type: 'person', label: 'Ada' },
      { id: 'b', type: 'person', label: 'Babbage' },
    ]);
    await graph.edges.add({ source: 'a', target: 'b', type: 'RELATED_TO' });
    const { nodes } = await graph
      .query()
      .nodes({ ids: ['a'] })
      .neighbors()
      .execute();
    expect(nodes.map(({ id }) => id).sort()).toEqual(['a', 'b']);
    expect(await graph.query().nodes({ type: 'person' }).count()).toBe(2);
  });

  it('construye un grafo desde documentos', async () => {
    await using graph = createKnowledgeGraph();
    for (const note of NOTES) {
      await graph.ingest({ ...note, type: 'markdown' });
    }
    expect((await graph.build()).status).toBe('completed');
    expect(await graph.query().nodes({ type: 'document' }).count()).toBe(2);
    const found = await graph.query().search('analítica').execute();
    expect(found.nodes.length).toBeGreaterThan(0);
  });
});

describe('providers sustituibles', () => {
  /** Escrito solo con los tipos públicos, como lo haría otro proyecto. */
  const capitals: EntityProvider = {
    name: 'capitals',
    version: '1.0.0',
    kind: 'entity',
    capabilities: [],
    execution: 'local',
    extract: async ({ documentId, chunkId, text }) => ({
      documentId,
      chunkId,
      mentions: [...text.matchAll(/\b[A-Z][a-z]+\b/g)].map((match) => ({
        text: match[0],
        type: 'person',
        provider: 'capitals',
        range: { start: match.index, end: match.index + match[0].length },
        confidence: 0.8,
        method: 'rules',
      })),
    }),
  };
  const dictionary = createDictionaryEntityProvider({
    entries: [{ canonical: 'Ada', type: 'person', terms: ['Ada'] }],
  });

  it.each([
    ['memoria y diccionario', undefined, dictionary],
    ['SQLite y diccionario', 'sqlite', dictionary],
    ['SQLite y provider propio', 'sqlite', capitals],
  ])(
    'actualiza y conserva la procedencia con %s',
    async (_name, storage, entity) => {
      await using graph = createKnowledgeGraph({
        workspace: 'notes',
        providers: {
          entity,
          parser: createMarkdownDocumentParserProvider(),
          relationship: createStructuralRelationshipProvider({
            workspaceId: 'notes',
          }),
          ...(storage === undefined
            ? {}
            : { storage: createSqliteGraphStorage({ path: ':memory:' }) }),
        },
      });
      for (const { id, content } of NOTES) {
        await graph.ingest({ id, title: id, content, type: 'markdown' });
      }
      expect((await graph.build()).status).toBe('completed');
      const people = async () =>
        (await graph.query().nodes({ type: 'person' }).execute()).nodes.map(
          ({ label }) => label,
        );
      expect(await people()).toContain('Ada');

      const before = await graph.snapshot();
      expect(before.edges.map(({ type }) => type)).toContain('REFERENCES');
      for (const edge of before.edges) {
        expect(edge.provenance, edge.type).not.toEqual([]);
        for (const { documentId } of edge.provenance) {
          expect(NOTES.map(({ id }) => id)).toContain(documentId);
        }
      }

      await graph.ingest({
        id: 'ada',
        title: 'ada',
        type: 'markdown',
        content: 'sin nombres ni enlaces.',
      });
      await graph.build();
      expect(await people()).not.toContain('Ada');
      const after = await graph.snapshot();
      expect(after.edges.map(({ type }) => type)).not.toContain('REFERENCES');
      // Lo que no cambió sigue igual.
      const untouched = before.nodes.find(({ label }) => label === 'babbage');
      expect(untouched).toBeDefined();
      expect(after.nodes).toContainEqual(untouched);
    },
  );
});

it('el mismo grafo se dibuja con tres renderers', async () => {
  await using graph = createKnowledgeGraph();
  await graph.nodes.addMany(
    ['a', 'b', 'c'].map((id) => ({ id, type: 'concept', label: id })),
  );
  await graph.edges.addMany([
    { id: 'ab', source: 'a', target: 'b', type: 'RELATED_TO' },
    { id: 'bc', source: 'b', target: 'c', type: 'RELATED_TO' },
  ]);
  const snapshot = await graph.snapshot();
  const { positions } = await createBasicLayoutProvider().compute(
    { nodes: snapshot.nodes, edges: snapshot.edges, algorithm: 'circular' },
    graph.createProcessingContext(),
  );
  const view = createGraphView({
    snapshot,
    positions: { nodes: positions },
  });

  const cy = cytoscape({ headless: true });
  const cytoscapeAdapter = createCytoscapeAdapter({ cy });
  cytoscapeAdapter.update(view);
  expect(cy.nodes('.kg-node').map((node) => String(node.data('kgId')))).toEqual(
    expect.arrayContaining(['a', 'b', 'c']),
  );
  expect(cy.edges('.kg-edge')).toHaveLength(2);

  let drawn: D3GraphData | undefined;
  const d3Adapter = createD3Adapter({
    render: (data) => {
      drawn = data;
    },
  });
  d3Adapter.update(view);
  expect(drawn?.nodes).toHaveLength(3);
  expect(drawn?.links).toHaveLength(2);

  const reactFlow = createReactFlowAdapter();
  reactFlow.update(view);
  expect(reactFlow.elements.getSnapshot().nodes).toHaveLength(3);
  expect(reactFlow.elements.getSnapshot().edges).toHaveLength(2);

  for (const adapter of [cytoscapeAdapter, d3Adapter, reactFlow]) {
    adapter.dispose();
  }
});
