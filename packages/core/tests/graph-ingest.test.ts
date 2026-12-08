import type { GraphStorageProvider } from '@caeher/knowledge-graph-contracts';
import { describe, expect, it } from 'vitest';

import { createKnowledgeGraph } from '../src/index.js';

describe('graph.ingest', () => {
  it('registers a document supplied inline with checksum and status', async () => {
    const graph = createKnowledgeGraph();
    await graph.initialize();

    const report = await graph.ingest({
      content: '# Nota',
      mimeType: 'text/markdown',
      origin: { uri: 'inline://note-1', relativePath: 'notes/nota.md' },
    });

    expect(report.ingested).toBe(1);
    expect(report.entries[0]?.status).toBe('ingested');
    expect(report.entries[0]?.origin.relativePath).toBe('notes/nota.md');

    const storage = graph.requireProvider(
      'graph-storage',
    ) as GraphStorageProvider;
    const metrics = await storage.getMetrics(graph.createProcessingContext());
    expect(metrics.documentCount).toBe(1);
  });

  it('marks repeated content as unchanged', async () => {
    const graph = createKnowledgeGraph();
    await graph.initialize();

    const document = {
      content: 'stable body',
      origin: { uri: 'inline://stable' },
    };

    const first = await graph.ingest(document);
    const second = await graph.ingest(document);

    expect(first.ingested).toBe(1);
    expect(second.unchanged).toBe(1);
    expect(second.entries[0]?.status).toBe('unchanged');
  });

  it('skips documents above maxDocumentBytes in the report', async () => {
    const graph = createKnowledgeGraph({
      limits: { maxDocumentBytes: 8 },
    });
    await graph.initialize();

    const report = await graph.ingest({
      content: 'this payload is too large',
      origin: { uri: 'inline://oversized' },
    });

    expect(report.skipped).toBe(1);
    expect(report.entries[0]?.status).toBe('skipped');
    expect(report.entries[0]?.reason).toContain('maxDocumentBytes');
  });
});
