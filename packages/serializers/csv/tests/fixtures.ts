import {
  normalizeGraphSnapshotInput,
  type GraphSnapshot,
} from '@caeher/knowledge-graph-graph-model';

export const SAMPLE_NOW = '2026-01-01T00:00:00.000Z';

export function sampleSnapshot(now = SAMPLE_NOW): GraphSnapshot {
  return normalizeGraphSnapshotInput(
    {
      metadata: {
        title: 'demo',
        description: 'sample graph',
        createdAt: now,
        updatedAt: now,
      },
      nodes: [
        {
          id: 'person-1',
          type: 'person',
          label: 'Ada',
          aliases: ['Ada Lovelace'],
          content: 'Mathematician',
          weight: 2,
          properties: { era: 'victorian' },
          metadata: { source: 'test' },
          provenance: [
            {
              origin: 'extracted',
              provider: 'parser',
              confidence: 0.8,
              documentId: 'doc-1',
              chunkId: 'c0',
              textRange: { start: 0, end: 10 },
            },
          ],
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'concept-1',
          type: 'concept',
          label: 'Analysis',
          createdAt: now,
          updatedAt: now,
        },
      ],
      edges: [
        {
          id: 'edge-a',
          source: 'person-1',
          target: 'concept-1',
          type: 'RELATED_TO',
          directed: true,
          weight: 0.4,
          confidence: 0.9,
          properties: { note: 'first' },
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'edge-b',
          source: 'person-1',
          target: 'concept-1',
          type: 'RELATED_TO',
          directed: true,
          weight: 0.1,
          confidence: 0.2,
          properties: { note: 'second' },
          provenance: [{ origin: 'inferred', method: 'llm', confidence: 0.2 }],
          createdAt: now,
          updatedAt: now,
        },
      ],
      communities: [
        {
          id: 'comm-1',
          label: 'main',
          memberNodeIds: ['person-1', 'concept-1'],
        },
      ],
    },
    { now },
  );
}
