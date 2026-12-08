import * as fc from 'fast-check';
import {
  createDeterministicEmbeddingProvider,
  type EntityProvider,
  type GraphStorageProvider,
  type SourceListingEntry,
  type SourceProvider,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import { createKeywordProvider } from '@caeher/knowledge-graph-provider-keywords';
import {
  createMarkdownDocumentParserProvider,
  createPlainTextDocumentParserProvider,
} from '@caeher/knowledge-graph-provider-parser-markdown';
import { sha256Hex } from '@caeher/knowledge-graph-graph-model';
import { describe, expect, it } from 'vitest';

import { createKnowledgeGraph, type KnowledgeGraph } from '../src/index.js';
import { createDictionaryEntityProvider } from './helpers/dictionary-entity-provider.js';

interface MemoryFile {
  content: string;
  listingChecksum: string;
}

function createMemorySource(
  name: string,
  files: Map<string, MemoryFile>,
): SourceProvider {
  return {
    name,
    version: '1.0.0',
    kind: 'source',
    execution: 'local',
    capabilities: ['batch', 'incremental'],
    async *list(): AsyncIterable<SourceListingEntry> {
      for (const [uri, file] of files) {
        yield {
          locator: uri,
          uri,
          relativePath: uri.replace('mem://', ''),
          mimeType: 'text/plain',
          checksum: file.listingChecksum,
        };
      }
    },
    async read(entry) {
      const file = files.get(entry.uri);
      if (file === undefined) {
        throw new Error(`missing ${entry.uri}`);
      }
      return {
        content: file.content,
        mimeType: 'text/plain',
        byteLength: new TextEncoder().encode(file.content).byteLength,
        checksum: await sha256Hex(file.content),
        origin: { uri: entry.uri, sourceProvider: name },
      };
    },
  };
}

function registerLocalExtraction(graph: KnowledgeGraph) {
  const parser = createMarkdownDocumentParserProvider();
  const plain = createPlainTextDocumentParserProvider();
  const keywords = createKeywordProvider({
    defaultMethod: 'yake',
    minScore: 0,
  });
  const entities = createDictionaryEntityProvider([
    { canonical: 'Laravel', type: 'technology', terms: ['Laravel'] },
    { canonical: 'PHP', type: 'technology', terms: ['PHP'] },
    { canonical: 'Eloquent', type: 'technology', terms: ['Eloquent'] },
  ]);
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

function normalizeSnapshot(snapshot: {
  readonly nodes: readonly {
    readonly id: string;
    readonly type: string;
    readonly label: string;
    readonly provenance: readonly { readonly documentId?: string }[];
  }[];
  readonly edges: readonly {
    readonly id: string;
    readonly type: string;
    readonly source: string;
    readonly target: string;
    readonly provenance: readonly { readonly documentId?: string }[];
  }[];
}) {
  const provenanceIds = (items: readonly { readonly documentId?: string }[]) =>
    items
      .map((item) => item.documentId)
      .filter((id): id is string => id !== undefined)
      .sort();
  return {
    nodes: [...snapshot.nodes]
      .map((node) => ({
        id: node.id,
        type: node.type,
        label: node.label,
        documents: provenanceIds(node.provenance),
      }))
      .sort((left, right) => left.id.localeCompare(right.id)),
    edges: [...snapshot.edges]
      .map((edge) => ({
        id: edge.id,
        type: edge.type,
        source: edge.source,
        target: edge.target,
        documents: provenanceIds(edge.provenance),
      }))
      .sort((left, right) => left.id.localeCompare(right.id)),
  };
}

async function createExtractingGraph(
  workspace: string,
  files: Map<string, MemoryFile>,
  options?: { readonly withEmbeddings?: boolean },
) {
  const graph = createKnowledgeGraph({
    workspace,
    providers: { source: createMemorySource('notes', files) },
  });
  registerLocalExtraction(graph);
  if (options?.withEmbeddings === true) {
    graph.providers.register({
      kind: 'embedding',
      name: 'demo',
      provider: createDeterministicEmbeddingProvider({
        name: 'demo',
        space: {
          model: 'embed-retire',
          dimensions: 8,
          normalization: 'l2',
        },
      }),
    });
    graph.providers.setDefault('embedding', 'demo');
  }
  await graph.initialize();
  return graph;
}

describe('document evidence retirement', () => {
  it('conserva una relación con evidencia en otro documento', async () => {
    const files = new Map<string, MemoryFile>([
      [
        'mem://a.md',
        { content: 'Laravel es un framework PHP.', listingChecksum: 'a1' },
      ],
      [
        'mem://b.md',
        { content: 'Eloquent pertenece a Laravel.', listingChecksum: 'b1' },
      ],
    ]);
    const graph = await createExtractingGraph('retire-shared', files);
    await graph.sync('notes');
    await graph.build();
    const before = await graph.snapshot();
    const laravel = before.nodes.find((node) => node.label === 'Laravel');
    expect(laravel).toBeDefined();
    const docsBefore = new Set(
      laravel?.provenance
        .map((item) => item.documentId)
        .filter((id): id is string => id !== undefined),
    );
    expect(docsBefore.size).toBe(2);

    files.delete('mem://a.md');
    await graph.sync('notes');
    const after = await graph.snapshot();
    const laravelAfter = after.nodes.find((node) => node.label === 'Laravel');
    expect(laravelAfter).toBeDefined();
    const docsAfter = new Set(
      laravelAfter?.provenance
        .map((item) => item.documentId)
        .filter((id): id is string => id !== undefined),
    );
    expect(docsAfter.size).toBe(1);
    expect(
      after.edges.some(
        (edge) =>
          edge.type === 'MENTIONS' &&
          edge.target === laravelAfter?.id &&
          edge.provenance.some((item) => item.documentId !== undefined),
      ),
    ).toBe(true);
  });

  it('reingestar un documento eliminado reproduce el mismo grafo', async () => {
    const files = new Map<string, MemoryFile>([
      [
        'mem://a.md',
        { content: 'Laravel es un framework PHP.', listingChecksum: 'a1' },
      ],
    ]);
    const graph = await createExtractingGraph('retire-reingest', files);
    await graph.sync('notes');
    await graph.build();
    const original = normalizeSnapshot(await graph.snapshot());

    files.clear();
    await graph.sync('notes');
    files.set('mem://a.md', {
      content: 'Laravel es un framework PHP.',
      listingChecksum: 'a1',
    });
    await graph.sync('notes');
    await graph.build();
    expect(normalizeSnapshot(await graph.snapshot())).toEqual(original);
  });

  it('no deja vectores de un documento eliminado', async () => {
    const files = new Map<string, MemoryFile>([
      [
        'mem://a.md',
        { content: 'Laravel es un framework PHP.', listingChecksum: 'a1' },
      ],
    ]);
    const graph = await createExtractingGraph('retire-vectors', files, {
      withEmbeddings: true,
    });
    await graph.sync('notes');
    await graph.build();
    const snapshot = await graph.snapshot();
    const chunkIds = snapshot.nodes
      .filter((node) => node.type === 'chunk')
      .map((node) => node.id);
    expect(chunkIds.length).toBeGreaterThan(0);

    const vectors = graph.requireProvider(
      'vector-storage',
    ) as VectorStorageProvider;
    const ctx = graph.createProcessingContext();
    const collection = await graph.vectors.resolveActiveCollection();
    const before = await vectors.get(collection, chunkIds, ctx);
    expect(before.some((record) => record !== undefined)).toBe(true);

    files.clear();
    await graph.sync('notes');
    const after = await vectors.get(collection, chunkIds, ctx);
    expect(after.every((record) => record === undefined)).toBe(true);
  });

  it('conserva nodos y relaciones definidos manualmente', async () => {
    const files = new Map<string, MemoryFile>([
      [
        'mem://a.md',
        { content: 'Laravel es un framework PHP.', listingChecksum: 'a1' },
      ],
    ]);
    const graph = await createExtractingGraph('retire-manual', files);
    await graph.nodes.add({
      id: 'manual-note',
      label: 'Nota manual',
      type: 'note',
    });
    await graph.edges.add({
      source: 'manual-note',
      target: 'manual-note',
      type: 'RELATED_TO',
    });
    await graph.sync('notes');
    await graph.build();
    files.clear();
    await graph.sync('notes');
    expect(await graph.nodes.has('manual-note')).toBe(true);
    const snapshot = await graph.snapshot();
    expect(
      snapshot.edges.some(
        (edge) =>
          edge.source === 'manual-note' && edge.target === 'manual-note',
      ),
    ).toBe(true);
  });

  it('marca huérfanos cuando la política es mark', async () => {
    const files = new Map<string, MemoryFile>([
      [
        'mem://a.md',
        { content: 'Laravel es un framework PHP.', listingChecksum: 'a1' },
      ],
    ]);
    const graph = createKnowledgeGraph({
      workspace: 'retire-mark',
      pipeline: { orphanNodes: 'mark' },
      providers: { source: createMemorySource('notes', files) },
    });
    registerLocalExtraction(graph);
    await graph.initialize();
    await graph.sync('notes');
    await graph.build();
    files.clear();
    await graph.sync('notes');
    const snapshot = await graph.snapshot();
    expect(snapshot.nodes.length).toBeGreaterThan(0);
    expect(
      snapshot.nodes.some((node) => node.metadata['orphan'] === true),
    ).toBe(true);
  });

  it('property: cambios incrementales equivalen a reconstruir desde cero', async () => {
    const contents = [
      'Laravel es un framework PHP.',
      'Eloquent pertenece a Laravel. Laravel usa PHP.',
      'PHP es un lenguaje.',
      'Texto sin entidades conocidas.',
    ] as const;
    const uris = ['mem://a.md', 'mem://b.md', 'mem://c.md'] as const;
    const strip = (element: {
      readonly createdAt?: string;
      readonly updatedAt?: string;
      readonly provenance: readonly unknown[];
    }) => ({
      ...element,
      createdAt: undefined,
      updatedAt: undefined,
      provenance: element.provenance.map((item) => JSON.stringify(item)).sort(),
    });
    const full = async (graph: KnowledgeGraph) => {
      const { nodes, edges } = await graph.snapshot();
      const byId = (left: { id: string }, right: { id: string }) =>
        left.id < right.id ? -1 : 1;
      return {
        nodes: [...nodes].sort(byId).map(strip),
        edges: [...edges].sort(byId).map(strip),
      };
    };

    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.record({
            uri: fc.constantFrom(...uris),
            content: fc.option(fc.constantFrom(...contents), {
              nil: undefined,
            }),
          }),
          { minLength: 1, maxLength: 5 },
        ),
        async (ops) => {
          const files = new Map<string, MemoryFile>();
          const incremental = await createExtractingGraph('prop', files);
          for (const [index, op] of ops.entries()) {
            if (op.content === undefined) {
              files.delete(op.uri);
            } else {
              files.set(op.uri, {
                content: op.content,
                listingChecksum: String(index),
              });
            }
            await incremental.sync('notes');
            await incremental.build();
          }
          // Un movimiento conserva el id antiguo: solo se comparan los estables.
          const rebuilt = await createExtractingGraph('prop', new Map(files));
          await rebuilt.sync('notes');
          await rebuilt.build();
          const ids = async (graph: KnowledgeGraph) =>
            (await graph.snapshot()).nodes
              .filter((node) => node.type === 'document')
              .map((node) => node.id)
              .sort();
          fc.pre(
            JSON.stringify(await ids(incremental)) ===
              JSON.stringify(await ids(rebuilt)),
          );
          expect(await full(incremental)).toEqual(await full(rebuilt));
        },
      ),
      { numRuns: 25 },
    );
  }, 60_000);

  it('actualiza el contenido y respeta lo que editó el usuario', async () => {
    const files = new Map<string, MemoryFile>([
      ['mem://a.md', { content: 'Laravel usa PHP.', listingChecksum: '1' }],
    ]);
    const graph = await createExtractingGraph('edit', files);
    await graph.sync('notes');
    await graph.build();
    const laravel = (await graph.snapshot()).nodes.find(
      (node) => node.label === 'Laravel',
    )!;
    await graph.nodes.update(laravel.id, {
      label: 'Laravel Framework',
      properties: { curated: true },
    });

    files.set('mem://a.md', {
      content: 'Laravel ya no menciona el lenguaje.',
      listingChecksum: '2',
    });
    await graph.sync('notes');
    await graph.build();
    const { nodes } = await graph.snapshot();
    expect(nodes.find((node) => node.type === 'document')?.content).toBe(
      'Laravel ya no menciona el lenguaje.',
    );
    expect(nodes.find((node) => node.id === laravel.id)).toMatchObject({
      label: 'Laravel Framework',
      properties: { curated: true },
    });
    expect(nodes.some((node) => node.label === 'PHP')).toBe(false);
  });

  it('conserva el grafo anterior si falla la extracción', async () => {
    const files = new Map<string, MemoryFile>([
      ['mem://a.md', { content: 'Laravel usa PHP.', listingChecksum: '1' }],
    ]);
    const graph = await createExtractingGraph('fail', files);
    await graph.sync('notes');
    await graph.build();
    const before = normalizeSnapshot(await graph.snapshot());

    graph.providers.register({
      kind: 'entity',
      name: 'broken',
      provider: {
        name: 'broken',
        version: '1.0.0',
        kind: 'entity',
        execution: 'local',
        capabilities: ['rules'],
        extract: () => Promise.reject(new Error('boom')),
      } as EntityProvider,
    });
    files.set('mem://a.md', { content: 'Eloquent.', listingChecksum: '2' });
    await graph.sync('notes');
    expect((await graph.build()).status).toBe('failed');
    expect(normalizeSnapshot(await graph.snapshot())).toEqual(before);
  });

  it('no resucita entidades fusionadas al reconstruir', async () => {
    const files = new Map<string, MemoryFile>([
      [
        'mem://a.md',
        { content: 'Laravel usa Eloquent.', listingChecksum: '1' },
      ],
    ]);
    const graph = await createExtractingGraph('merged', files);
    await graph.sync('notes');
    await graph.build();
    const find = async (label: string) =>
      (await graph.snapshot()).nodes.find(
        (node) => node.type === 'technology' && node.label === label,
      );
    const laravel = (await find('Laravel'))!;
    const eloquent = (await find('Eloquent'))!;
    await graph.entities.merge({
      sourceIds: [laravel.id, eloquent.id],
      canonicalId: laravel.id,
      authorship: { kind: 'manual' },
    });

    files.set('mem://a.md', {
      content: 'Solo Eloquent.',
      listingChecksum: '2',
    });
    await graph.sync('notes');
    await graph.build();
    expect(await find('Eloquent')).toBeUndefined();
    const merged = await find('Laravel');
    expect(merged?.aliases).toContain('Eloquent');
    expect(
      (await graph.snapshot()).edges.some(
        (edge) => edge.type === 'MENTIONS' && edge.target === laravel.id,
      ),
    ).toBe(true);
  });
});

describe('last built checksum', () => {
  it('un segundo build idéntico no reescribe el grafo', async () => {
    const graph = createKnowledgeGraph({ workspace: 'retire-stable-build' });
    registerLocalExtraction(graph);
    await graph.initialize();
    await graph.ingest({
      id: 'document-1',
      type: 'markdown',
      content: 'Laravel es un framework PHP.',
    });
    await graph.build();
    const storage = graph.requireProvider(
      'graph-storage',
    ) as GraphStorageProvider;
    const first = await storage.getMetrics(graph.createProcessingContext());
    const report = await graph.build();
    expect(report.nodesUpserted).toBe(0);
    expect(report.edgesUpserted).toBe(0);
    const second = await storage.getMetrics(graph.createProcessingContext());
    expect(second.nodeCount).toBe(first.nodeCount);
  });
});
