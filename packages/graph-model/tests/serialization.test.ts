import { describe, expect, it } from 'vitest';
import {
  normalizeGraphSnapshotInput,
  type GraphSnapshot,
} from '../src/index.js';

describe('JSON serialization', () => {
  it('round-trips snapshots without losing fields', () => {
    const snapshot = normalizeGraphSnapshotInput({
      metadata: { title: 'demo' },
      nodes: [
        {
          id: 'n1',
          type: 'entity',
          label: 'Node',
          aliases: ['alias'],
          weight: 2,
          properties: { tier: 1 },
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
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-02T00:00:00.000Z',
        },
      ],
      edges: [
        {
          id: 'e1',
          source: 'n1',
          target: 'n1',
          type: 'loop',
          directed: true,
          weight: 0.5,
          confidence: 0.7,
        },
      ],
      communities: [{ id: 'c1', memberNodeIds: ['n1'] }],
    });

    const json = JSON.stringify(snapshot);
    const parsed = JSON.parse(json) as GraphSnapshot;

    expect(parsed).toEqual(snapshot);
    expect(typeof parsed.nodes[0]?.createdAt).toBe('string');
    expect(parsed.edges[0]?.weight).toBe(0.5);
    expect(parsed.edges[0]?.confidence).toBe(0.7);
  });
});
