import * as fc from 'fast-check';
import { KnowledgeGraphValidationError } from '@caeher/knowledge-graph-contracts';
import { describe, expect, it, vi } from 'vitest';

import { createKnowledgeGraph } from '../src/index.js';

async function bodyToString(
  body: string | AsyncIterable<string>,
): Promise<string> {
  if (typeof body === 'string') {
    return body;
  }
  const chunks: string[] = [];
  for await (const line of body) {
    chunks.push(line);
  }
  return chunks.join('');
}

describe('graph snapshot import and export', () => {
  it('exports and imports an equivalent graph', async () => {
    const graph = createKnowledgeGraph();
    await graph.initialize();

    await graph.nodes.add({ id: 'a', label: 'A', type: 'entity', weight: 2 });
    await graph.nodes.add({
      id: 'b',
      label: 'B',
      type: 'entity',
      aliases: ['beta'],
    });
    await graph.edges.add({
      source: 'a',
      target: 'b',
      type: 'RELATED_TO',
      weight: 3,
    });

    const before = await graph.snapshot();
    const exported = await graph.export({ destination: 'memory://test' });
    expect(exported.format).toBe('json');

    const imported = createKnowledgeGraph();
    await imported.initialize();
    const exportedJson = await bodyToString(exported.body);
    await imported.import(exportedJson, {
      mode: 'replace',
      source: 'memory://test',
    });
    const after = await imported.snapshot();

    expect(after.nodes).toEqual(before.nodes);
    expect(after.edges).toEqual(before.edges);
  });

  it('imports the same file twice in merge mode without duplicating entities', async () => {
    const graph = createKnowledgeGraph();
    await graph.initialize();

    await graph.nodes.add({ id: 'n1', label: 'One', type: 'entity' });
    const exported = await graph.export();
    const json = await bodyToString(exported.body);

    await graph.import(json, { mode: 'merge' });
    await graph.import(json, { mode: 'merge' });

    expect(await graph.nodes.has('n1')).toBe(true);
    expect(await graph.snapshot()).toEqual(exported.snapshot);
  });

  it('rejects files with a future snapshot version', async () => {
    const graph = createKnowledgeGraph();
    await graph.initialize();

    const future = JSON.stringify({
      fileVersion: 99,
      exportedAt: new Date(0).toISOString(),
      format: 'json',
      payload: {
        metadata: {
          schemaVersion: '1.0.0',
          createdAt: new Date(0).toISOString(),
          updatedAt: new Date(0).toISOString(),
          properties: {},
        },
        nodes: [],
        edges: [],
        communities: [],
      },
    });

    await expect(graph.import(future, { mode: 'replace' })).rejects.toThrow(
      KnowledgeGraphValidationError,
    );
    await expect(graph.import(future, { mode: 'replace' })).rejects.toThrow(
      /newer than the supported version/,
    );
  });

  it('emits graph:exported and graph:imported', async () => {
    const graph = createKnowledgeGraph();
    await graph.initialize();

    const exportedHandler = vi.fn();
    const importedHandler = vi.fn();
    graph.events.on('graph:exported', exportedHandler);
    graph.events.on('graph:imported', importedHandler);

    await graph.nodes.add({ id: 'x', label: 'X', type: 'entity' });
    const exported = await graph.export({ destination: 'file.json' });
    const json = await bodyToString(exported.body);

    const target = createKnowledgeGraph();
    await target.initialize();
    target.events.on('graph:imported', importedHandler);
    await target.import(json, { mode: 'replace', source: 'file.json' });

    expect(exportedHandler).toHaveBeenCalledTimes(1);
    expect(importedHandler).toHaveBeenCalledTimes(1);
    expect(exportedHandler.mock.calls[0]?.[0]?.destination).toBe('file.json');
    expect(importedHandler.mock.calls[0]?.[0]?.source).toBe('file.json');
  });

  it('property: export/import preserves node count for random manual graphs', async () => {
    const nodeArbitrary = fc.record({
      id: fc.stringMatching(/^[a-z][a-z0-9]{0,5}$/),
      label: fc.string({ minLength: 1, maxLength: 8 }),
      type: fc.constant('entity'),
    });

    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(nodeArbitrary, {
          minLength: 1,
          maxLength: 5,
          selector: (node) => node.id,
        }),
        async (nodes) => {
          const graph = createKnowledgeGraph();
          await graph.initialize();
          for (const node of nodes) {
            await graph.nodes.add(node);
          }

          const exported = await graph.export();
          const json = await bodyToString(exported.body);
          const restored = createKnowledgeGraph();
          await restored.initialize();
          await restored.import(json, { mode: 'replace' });
          const snapshot = await restored.snapshot();
          return snapshot.nodes.length === nodes.length;
        },
      ),
      { numRuns: 20 },
    );
  });

  it('limits snapshot() to a fluent query subset', async () => {
    const graph = createKnowledgeGraph();
    await graph.initialize();

    await graph.nodes.add({ id: 'keep', label: 'Keep', type: 'entity' });
    await graph.nodes.add({ id: 'drop', label: 'Drop', type: 'entity' });

    const partial = await graph.snapshot({
      query: graph.query().nodes({ ids: ['keep'] }),
    });

    expect(partial.nodes.map((node) => node.id)).toEqual(['keep']);
    expect(partial.edges).toHaveLength(0);
  });
});
