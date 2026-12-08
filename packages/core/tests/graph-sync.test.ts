import {
  createDeterministicEmbeddingProvider,
  type CacheProvider,
  type ChunkingProvider,
  type GraphStorageProvider,
  type SourceListingEntry,
  type SourceProvider,
} from '@caeher/knowledge-graph-contracts';
import { sha256Hex } from '@caeher/knowledge-graph-graph-model';
import { describe, expect, it } from 'vitest';

import { createKnowledgeGraph } from '../src/index.js';

interface MemoryFile {
  content: string;
  listingChecksum?: string | undefined;
  modifiedAt?: string | undefined;
}

function createMemorySource(
  name: string,
  files: Map<string, MemoryFile>,
  options?: {
    readonly failListAfter?: number | undefined;
    readonly onRead?: ((uri: string) => void) | undefined;
    readonly onList?: (() => void) | undefined;
  },
): SourceProvider {
  return {
    name,
    version: '1.0.0',
    kind: 'source',
    execution: 'local',
    capabilities: ['batch', 'incremental'],
    async *list(): AsyncIterable<SourceListingEntry> {
      options?.onList?.();
      let yielded = 0;
      for (const [uri, file] of files) {
        if (
          options?.failListAfter !== undefined &&
          yielded >= options.failListAfter
        ) {
          throw new Error('partial listing failure');
        }
        const encoder = new TextEncoder();
        yield {
          locator: uri,
          uri,
          relativePath: uri.replace('mem://', ''),
          mimeType: 'text/plain',
          byteLength: encoder.encode(file.content).byteLength,
          ...(file.listingChecksum === undefined
            ? {}
            : { checksum: file.listingChecksum }),
          ...(file.modifiedAt === undefined
            ? {}
            : { modifiedAt: file.modifiedAt }),
        };
        yielded += 1;
      }
    },
    async read(entry, ctx) {
      options?.onRead?.(entry.uri);
      ctx.signal.throwIfAborted();
      const file = files.get(entry.uri);
      if (file === undefined) {
        throw new Error(`missing ${entry.uri}`);
      }
      const bytes = new TextEncoder().encode(file.content);
      return {
        content: file.content,
        mimeType: 'text/plain',
        byteLength: bytes.byteLength,
        checksum: await sha256Hex(file.content),
        origin: {
          uri: entry.uri,
          relativePath: entry.relativePath,
          sourceProvider: name,
        },
      };
    },
  };
}

function createParagraphChunking(): ChunkingProvider {
  return {
    name: 'paragraphs',
    version: '1.0.0',
    kind: 'chunking',
    execution: 'local',
    capabilities: ['fixed-size'],
    async chunk(input) {
      const parts = input.source.split('\n\n');
      let offset = 0;
      return {
        chunks: parts.map((text, index) => {
          const start = offset;
          const end = start + text.length;
          offset = end + 2;
          return {
            id: `${input.documentId}:p${String(index)}`,
            documentId: input.documentId,
            text,
            range: { start, end },
            occurrence: index,
            detectedLanguage: 'und',
          };
        }),
      };
    },
  };
}

describe('graph.sync', () => {
  it('clasifica altas, cambios, bajas e inalterados', async () => {
    const files = new Map<string, MemoryFile>([
      ['mem://a.md', { content: 'alpha', listingChecksum: 'etag-a1' }],
      ['mem://b.md', { content: 'beta', listingChecksum: 'etag-b1' }],
    ]);
    const graph = createKnowledgeGraph({
      workspace: 'sync-classify',
      providers: { source: createMemorySource('notes', files) },
    });
    await graph.initialize();

    const first = await graph.sync('notes');
    expect(first.added).toBe(2);
    expect(first.entries.map((entry) => entry.change).sort()).toEqual([
      'added',
      'added',
    ]);

    files.set('mem://a.md', { content: 'alpha-2', listingChecksum: 'etag-a2' });
    const second = await graph.sync({ source: 'notes' });
    expect(second.updated).toBe(1);
    expect(second.unchanged).toBe(1);

    files.delete('mem://b.md');
    const third = await graph.sync('notes');
    expect(third.removed).toBe(1);
    expect(third.unchanged).toBe(1);
  });

  it('compara la huella del listado antes del hash de contenido', async () => {
    const files = new Map<string, MemoryFile>([
      ['mem://a.md', { content: 'stable', listingChecksum: 'etag-1' }],
    ]);
    const reads: string[] = [];
    const graph = createKnowledgeGraph({
      workspace: 'sync-fingerprint',
      providers: {
        source: createMemorySource('notes', files, {
          onRead: (uri) => {
            reads.push(uri);
          },
        }),
      },
    });
    await graph.initialize();

    await graph.sync('notes');
    expect(reads).toEqual(['mem://a.md']);

    files.set('mem://a.md', {
      content: 'changed-body',
      listingChecksum: 'etag-1',
    });
    const skipped = await graph.sync('notes');
    expect(reads).toEqual(['mem://a.md']);
    expect(skipped.unchanged).toBe(1);

    files.set('mem://a.md', {
      content: 'changed-body',
      listingChecksum: 'etag-2',
    });
    const readAgain = await graph.sync('notes');
    expect(reads).toEqual(['mem://a.md', 'mem://a.md']);
    expect(readAgain.updated).toBe(1);
  });

  it('omite la lectura cuando coinciden mtime y tamaño', async () => {
    const files = new Map<string, MemoryFile>([
      [
        'mem://a.md',
        { content: 'mtime-body', modifiedAt: '2026-01-01T00:00:00.000Z' },
      ],
    ]);
    const reads: string[] = [];
    const graph = createKnowledgeGraph({
      workspace: 'sync-mtime',
      providers: {
        source: createMemorySource('notes', files, {
          onRead: (uri) => {
            reads.push(uri);
          },
        }),
      },
    });
    await graph.initialize();
    await graph.sync('notes');
    expect(reads).toHaveLength(1);
    const again = await graph.sync('notes');
    expect(reads).toHaveLength(1);
    expect(again.unchanged).toBe(1);
  });

  it('detecta un rename con el mismo contenido y conserva el documentId', async () => {
    const files = new Map<string, MemoryFile>([
      ['mem://old.md', { content: 'same-bytes', listingChecksum: 'etag-old' }],
    ]);
    const graph = createKnowledgeGraph({
      workspace: 'sync-moved',
      providers: { source: createMemorySource('notes', files) },
    });
    await graph.initialize();
    const first = await graph.sync('notes');
    const originalId = first.entries[0]?.documentId;
    expect(originalId).toBeDefined();

    files.delete('mem://old.md');
    files.set('mem://new.md', {
      content: 'same-bytes',
      listingChecksum: 'etag-new',
    });
    const moved = await graph.sync('notes');
    expect(moved.moved).toBe(1);
    expect(moved.removed).toBe(0);
    expect(moved.entries[0]?.documentId).toBe(originalId);
    expect(moved.entries[0]?.origin.uri).toBe('mem://new.md');
  });

  it('no asigna el mismo original a dos copias movidas', async () => {
    const files = new Map<string, MemoryFile>([
      ['mem://old.md', { content: 'same', listingChecksum: '1' }],
    ]);
    const graph = createKnowledgeGraph({
      workspace: 'sync-moved-twice',
      providers: { source: createMemorySource('notes', files) },
    });
    await graph.sync('notes');
    files.delete('mem://old.md');
    files.set('mem://x.md', { content: 'same', listingChecksum: '2' });
    files.set('mem://y.md', { content: 'same', listingChecksum: '3' });
    const report = await graph.sync('notes');
    expect(report).toMatchObject({ moved: 1, added: 1 });
    expect(new Set(report.entries.map((item) => item.documentId)).size).toBe(2);
  });

  it('un archivo nuevo en la ruta de uno movido recibe otro id', async () => {
    const files = new Map<string, MemoryFile>([
      ['mem://a.md', { content: 'first', listingChecksum: '1' }],
    ]);
    const graph = createKnowledgeGraph({
      workspace: 'sync-reused-path',
      providers: { source: createMemorySource('notes', files) },
    });
    await graph.sync('notes');
    files.delete('mem://a.md');
    files.set('mem://b.md', { content: 'first', listingChecksum: '2' });
    await graph.sync('notes');
    files.set('mem://a.md', { content: 'second', listingChecksum: '3' });
    const report = await graph.sync('notes');
    expect(report).toMatchObject({ added: 1, unchanged: 1 });
    expect(new Set(report.entries.map((item) => item.documentId)).size).toBe(2);
    expect(await graph.sync('notes')).toMatchObject({ unchanged: 2 });
  });

  it('no interpreta un listado parcial como bajas', async () => {
    const files = new Map<string, MemoryFile>([
      ['mem://a.md', { content: 'keep-a', listingChecksum: 'a1' }],
      ['mem://b.md', { content: 'keep-b', listingChecksum: 'b1' }],
    ]);
    const listing = { failListAfter: undefined as number | undefined };
    const graph = createKnowledgeGraph({
      workspace: 'sync-partial',
      providers: { source: createMemorySource('notes', files, listing) },
    });
    await graph.initialize();
    await graph.sync('notes');

    listing.failListAfter = 1;
    const report = await graph.sync('notes');
    expect(report.listingComplete).toBe(false);
    expect(report.removed).toBe(0);
    const storage = graph.requireProvider(
      'graph-storage',
    ) as GraphStorageProvider;
    const remaining = await storage.listDocumentMetadata(
      { limit: 10 },
      graph.createProcessingContext(),
    );
    expect(
      remaining.items.filter((item) => item.metadata['status'] !== 'removed')
        .length,
    ).toBe(2);
  });

  it('reintenta una sync interrumpida sin duplicar documentos', async () => {
    const files = new Map<string, MemoryFile>([
      ['mem://a.md', { content: 'one', listingChecksum: 'a1' }],
      ['mem://b.md', { content: 'two', listingChecksum: 'b1' }],
    ]);
    const controller = new AbortController();
    const graph = createKnowledgeGraph({
      workspace: 'sync-retry',
      providers: {
        source: createMemorySource('notes', files, {
          onRead: (uri) => {
            if (uri === 'mem://b.md') {
              controller.abort();
            }
          },
        }),
      },
    });
    await graph.initialize();
    const interrupted = await graph.sync('notes', {
      signal: controller.signal,
    });
    expect(interrupted.added + interrupted.failed).toBeGreaterThan(0);

    const storage = graph.requireProvider(
      'graph-storage',
    ) as GraphStorageProvider;
    const afterInterrupt = await storage.listDocumentMetadata(
      { limit: 10 },
      graph.createProcessingContext(),
    );
    const retry = await graph.sync('notes');
    const afterRetry = await storage.listDocumentMetadata(
      { limit: 10 },
      graph.createProcessingContext(),
    );
    expect(afterInterrupt.items.length).toBeLessThanOrEqual(2);
    expect(retry.added + retry.unchanged + retry.updated).toBe(2);
    expect(afterRetry.items).toHaveLength(2);
  });

  it('dry-run clasifica sin escribir ni emitir eventos', async () => {
    const files = new Map<string, MemoryFile>([
      ['mem://a.md', { content: 'keep', listingChecksum: 'a1' }],
      ['mem://b.md', { content: 'drop', listingChecksum: 'b1' }],
    ]);
    const graph = createKnowledgeGraph({
      workspace: 'sync-dry-run',
      providers: { source: createMemorySource('notes', files) },
    });
    await graph.initialize();
    await graph.sync('notes');
    files.delete('mem://b.md');
    files.set('mem://c.md', { content: 'new', listingChecksum: 'c1' });

    const events: string[] = [];
    graph.events.on('document:added', () => {
      events.push('added');
    });
    graph.events.on('document:updated', () => {
      events.push('updated');
    });
    graph.events.on('document:removed', () => {
      events.push('removed');
    });

    const preview = await graph.sync('notes', { dryRun: true });
    expect(preview.dryRun).toBe(true);
    expect(preview.added).toBe(1);
    expect(preview.removed).toBe(1);
    expect(events).toEqual([]);

    const storage = graph.requireProvider(
      'graph-storage',
    ) as GraphStorageProvider;
    const records = await storage.listDocumentMetadata(
      { limit: 10 },
      graph.createProcessingContext(),
    );
    expect(records.items).toHaveLength(2);
    expect(
      records.items.every((item) => item.metadata['status'] !== 'removed'),
    ).toBe(true);
  });

  it('emite document:added, document:updated y document:removed', async () => {
    const files = new Map<string, MemoryFile>([
      ['mem://a.md', { content: 'v1', listingChecksum: 'a1' }],
    ]);
    const graph = createKnowledgeGraph({
      workspace: 'sync-events',
      providers: { source: createMemorySource('notes', files) },
    });
    await graph.initialize();
    const events: string[] = [];
    graph.events.on('document:added', () => {
      events.push('added');
    });
    graph.events.on('document:updated', () => {
      events.push('updated');
    });
    graph.events.on('document:removed', () => {
      events.push('removed');
    });

    await graph.sync('notes');
    files.set('mem://a.md', { content: 'v2', listingChecksum: 'a2' });
    await graph.sync('notes');
    files.delete('mem://a.md');
    await graph.sync('notes');
    expect(events).toEqual(['added', 'updated', 'removed']);
  });

  it('al cambiar un párrafo solo genera embeddings del chunk afectado', async () => {
    const files = new Map<string, MemoryFile>([
      [
        'mem://note.md',
        { content: 'alpha paragraph\n\nbeta paragraph', listingChecksum: 'n1' },
      ],
    ]);
    const embedded: string[] = [];
    const graph = createKnowledgeGraph({
      workspace: 'sync-embed-chunks',
      providers: { source: createMemorySource('notes', files) },
    });
    graph.providers.register({
      kind: 'chunking',
      name: 'paragraphs',
      provider: createParagraphChunking(),
    });
    graph.providers.register({
      kind: 'embedding',
      name: 'demo',
      provider: createDeterministicEmbeddingProvider({
        name: 'demo',
        space: {
          model: 'embed-sync',
          dimensions: 8,
          normalization: 'l2',
        },
        onEmbedCall(items) {
          embedded.push(...items.map((item) => item.text));
        },
      }),
    });
    graph.providers.setDefault('embedding', 'demo');
    await graph.initialize();

    await graph.sync('notes');
    await graph.build();
    expect(embedded.sort()).toEqual(['alpha paragraph', 'beta paragraph']);

    const cache = graph.requireProvider('cache') as CacheProvider;
    await cache.invalidateByTags(
      ['kind:embedding'],
      { namespace: 'embedding-results' },
      graph.createProcessingContext(),
    );
    embedded.length = 0;

    files.set('mem://note.md', {
      content: 'alpha paragraph\n\ngamma paragraph',
      listingChecksum: 'n2',
    });
    await graph.sync('notes');
    await graph.build();
    expect(embedded).toEqual(['gamma paragraph']);
  });
});
