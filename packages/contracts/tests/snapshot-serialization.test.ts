import * as fc from 'fast-check';
import {
  normalizeGraphSnapshotInput,
  type NodeInput,
} from '@caeher/knowledge-graph-graph-model';
import { describe, expect, it } from 'vitest';

import {
  exportSnapshotToJson,
  importSnapshotFromSource,
  KNOWLEDGE_GRAPH_SNAPSHOT_FILE_VERSION,
  parseVersionedSnapshotFile,
} from '../src/index.js';

function sampleSnapshot() {
  return normalizeGraphSnapshotInput({
    metadata: { title: 'test-graph' },
    nodes: [
      {
        id: 'a',
        label: 'A',
        type: 'entity',
        properties: { rank: 1 },
        provenance: [{ origin: 'manual', documentId: 'test' }],
      },
      {
        id: 'b',
        label: 'B',
        type: 'entity',
        aliases: ['beta'],
      },
    ],
    edges: [
      {
        id: 'edge-ab',
        source: 'a',
        target: 'b',
        type: 'RELATED_TO',
        weight: 2,
      },
    ],
    communities: [
      {
        id: 'c1',
        memberNodeIds: ['a', 'b'],
        label: 'pair',
      },
    ],
  });
}

describe('versioned snapshot JSON codec', () => {
  it('round-trips snapshots without losing fields', async () => {
    const snapshot = sampleSnapshot();
    const exported = exportSnapshotToJson({
      metadata: snapshot.metadata,
      nodes: snapshot.nodes,
      edges: snapshot.edges,
      communities: snapshot.communities,
    });
    expect(typeof exported.body).toBe('string');

    const imported = await importSnapshotFromSource(exported.body, 'json');
    expect(imported.snapshot).toEqual({
      metadata: snapshot.metadata,
      nodes: snapshot.nodes,
      edges: snapshot.edges,
      communities: snapshot.communities,
    });
  });

  it('rejects snapshot files with a future fileVersion', () => {
    const future = {
      fileVersion: KNOWLEDGE_GRAPH_SNAPSHOT_FILE_VERSION + 1,
      exportedAt: new Date(0).toISOString(),
      format: 'json',
      payload: sampleSnapshot(),
    };

    expect(() => parseVersionedSnapshotFile(future)).toThrowError(
      /newer than the supported version/,
    );
  });

  it('property: JSON export and import preserves node and edge counts', async () => {
    const nodeArbitrary = fc.record({
      id: fc.stringMatching(/^[a-z][a-z0-9]{0,6}$/),
      label: fc.string({ minLength: 1, maxLength: 12 }),
      type: fc.constant('entity'),
    }) as fc.Arbitrary<NodeInput>;

    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(nodeArbitrary, {
          minLength: 1,
          maxLength: 6,
          selector: (node) => node.id,
        }),
        async (nodes) => {
          const snapshot = normalizeGraphSnapshotInput({
            nodes,
            edges: [],
          });
          const exported = exportSnapshotToJson({
            metadata: snapshot.metadata,
            nodes: snapshot.nodes,
            edges: snapshot.edges,
            communities: [],
          });
          if (typeof exported.body !== 'string') {
            return false;
          }
          const imported = await importSnapshotFromSource(
            exported.body,
            'json',
          );
          return (
            imported.snapshot.nodes.length === snapshot.nodes.length &&
            imported.snapshot.edges.length === snapshot.edges.length
          );
        },
      ),
      { numRuns: 25 },
    );
  });
});
