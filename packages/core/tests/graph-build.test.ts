import type { GraphStorageProvider } from '@knowledge-graph/contracts';
import { createEntityProvider } from '@knowledge-graph/provider-entities';
import { createKeywordProvider } from '@knowledge-graph/provider-keywords';
import {
  createMarkdownDocumentParserProvider,
  createPlainTextDocumentParserProvider,
} from '@knowledge-graph/provider-parser-markdown';
import { describe, expect, it } from 'vitest';

import { createKnowledgeGraph, type KnowledgeGraph } from '../src/index.js';

const LARAVEL_TEXT =
  'Laravel es un framework PHP. Utiliza MVC y proporciona Eloquent.';

function snapshotGraph(snapshot: {
  readonly nodes: readonly { readonly id: string }[];
  readonly edges: readonly { readonly id: string }[];
}) {
  return {
    nodes: [...snapshot.nodes].sort((left, right) =>
      left.id.localeCompare(right.id),
    ),
    edges: [...snapshot.edges].sort((left, right) =>
      left.id.localeCompare(right.id),
    ),
  };
}

async function ingestLaravel(graph: KnowledgeGraph, id = 'document-1') {
  return graph.ingest({
    id,
    type: 'markdown',
    content: LARAVEL_TEXT,
  });
}

function registerLocalExtraction(graph: KnowledgeGraph) {
  const parser = createMarkdownDocumentParserProvider();
  const plain = createPlainTextDocumentParserProvider();
  const keywords = createKeywordProvider({ defaultMethod: 'yake', minScore: 0 });
  const entities = createEntityProvider({
    dictionary: {
      entries: [
        {
          canonical: 'Laravel',
          type: 'technology',
          terms: ['Laravel'],
        },
        { canonical: 'PHP', type: 'technology', terms: ['PHP'] },
        { canonical: 'MVC', type: 'concept', terms: ['MVC'] },
        {
          canonical: 'Eloquent',
          type: 'technology',
          terms: ['Eloquent'],
        },
      ],
    },
  });
  graph.providers.register({
    kind: 'parser',
    name: parser.name,
    provider: parser,
  });
  graph.providers.register({
    kind: 'parser',
    name: plain.name,
    provider: plain,
  });
  graph.providers.register({
    kind: 'keyword',
    name: keywords.name,
    provider: keywords,
  });
  graph.providers.register({
    kind: 'entity',
    name: entities.name,
    provider: entities,
  });
}

describe('graph.build', () => {
  it('builds a graph from inline ingest using only local providers', async () => {
    const graph = createKnowledgeGraph();
    registerLocalExtraction(graph);
    await graph.initialize();

    await ingestLaravel(graph);
    const progress: string[] = [];
    const report = await graph.build({
      onProgress: (update) => {
        progress.push(update.stageId);
      },
    });
    const snapshot = await graph.snapshot();

    expect(report.status).toBe('completed');
    expect(progress.length).toBeGreaterThan(0);
    expect(snapshot.nodes.some((node) => node.type === 'document')).toBe(true);
    expect(
      snapshot.nodes.some(
        (node) => node.label === 'Laravel' || node.type === 'keyword',
      ),
    ).toBe(true);
    expect(snapshot.edges.some((edge) => edge.type === 'MENTIONS')).toBe(true);
  });

  it('keeps the graph identical, including updatedAt, on a second build', async () => {
    const graph = createKnowledgeGraph();
    registerLocalExtraction(graph);
    await graph.initialize();
    await ingestLaravel(graph);

    await graph.build();
    const first = snapshotGraph(await graph.snapshot());
    await new Promise((resolve) => setTimeout(resolve, 5));
    const secondReport = await graph.build();
    const second = snapshotGraph(await graph.snapshot());

    expect(secondReport.nodesUpserted).toBe(0);
    expect(secondReport.edgesUpserted).toBe(0);
    expect(second).toEqual(first);
  });

  it('omits optional stages without providers and reports them', async () => {
    const graph = createKnowledgeGraph();
    await graph.initialize();
    await ingestLaravel(graph);

    const report = await graph.build({ preset: 'code' });
    const snapshot = await graph.snapshot();
    const omittedKinds = report.omittedStages.map((stage) => stage.providerKind);

    expect(report.status).toBe('completed');
    expect(omittedKinds).toEqual(
      expect.arrayContaining([
        'parser',
        'keyword',
        'entity',
        'relationship',
        'embedding',
        'code-parser',
      ]),
    );
    expect(snapshot.nodes).toHaveLength(2);
    expect(snapshot.nodes.map((node) => node.type).sort()).toEqual([
      'chunk',
      'document',
    ]);
  });

  it('merges shared entities into one node with evidence from both documents', async () => {
    const graph = createKnowledgeGraph();
    registerLocalExtraction(graph);
    await graph.initialize();

    await graph.ingest({
      id: 'doc-a',
      type: 'markdown',
      content: 'Laravel es un framework PHP.',
    });
    await graph.ingest({
      id: 'doc-b',
      type: 'markdown',
      content: 'Eloquent pertenece a Laravel.',
    });

    await graph.build();
    const snapshot = await graph.snapshot();
    const laravel = snapshot.nodes.filter((node) => node.label === 'Laravel');
    expect(laravel).toHaveLength(1);
    const documents = new Set(
      laravel[0]?.provenance
        .map((item) => item.documentId)
        .filter((id): id is string => id !== undefined),
    );
    expect(documents.has('doc-a')).toBe(true);
    expect(documents.has('doc-b')).toBe(true);
  });

  it('cancels build when the signal is already aborted', async () => {
    const graph = createKnowledgeGraph();
    await graph.initialize();
    await ingestLaravel(graph);
    const controller = new AbortController();
    controller.abort();

    const report = await graph.build({ signal: controller.signal });
    expect(report.status).toBe('cancelled');
  });
});

describe('graph.ingest inline documents', () => {
  it('stores the ergonomic id and body for later builds', async () => {
    const graph = createKnowledgeGraph();
    await graph.initialize();
    const report = await ingestLaravel(graph);
    expect(report.entries[0]?.documentId).toBe('document-1');

    const storage = graph.requireProvider(
      'graph-storage',
    ) as GraphStorageProvider;
    const [metadata] = await storage.getDocumentMetadata(
      ['document-1'],
      graph.createProcessingContext(),
    );
    expect(metadata?.metadata['content']).toBe(LARAVEL_TEXT);
  });
});
