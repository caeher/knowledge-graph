import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EDGE_CONFIDENCE,
  DEFAULT_EDGE_DIRECTED,
  DEFAULT_EDGE_WEIGHT,
  DEFAULT_NODE_WEIGHT,
  GRAPH_MODEL_SCHEMA_VERSION,
  normalizeEdgeInput,
  normalizeGraphSnapshotInput,
  normalizeNodeInput,
} from '../src/index.js';

const FIXED_NOW = '2026-12-06T00:00:00.000Z';

describe('NodeInput and EdgeInput defaults', () => {
  it('applies node defaults for optional fields', () => {
    const node = normalizeNodeInput(
      { id: 'n1', type: 'entity', label: 'Acme' },
      { now: FIXED_NOW },
    );
    expect(node.weight).toBe(DEFAULT_NODE_WEIGHT);
    expect(node.aliases).toEqual([]);
    expect(node.properties).toEqual({});
    expect(node.metadata).toEqual({});
    expect(node.provenance).toEqual([]);
    expect(node.createdAt).toBe(FIXED_NOW);
    expect(node.updatedAt).toBe(FIXED_NOW);
    expect('content' in node).toBe(false);
  });

  it('applies edge defaults and keeps weight independent from confidence', () => {
    const edge = normalizeEdgeInput(
      {
        id: 'e1',
        source: 'n1',
        target: 'n2',
        type: 'employs',
        weight: 0.2,
      },
      { now: FIXED_NOW },
    );
    expect(edge.directed).toBe(DEFAULT_EDGE_DIRECTED);
    expect(edge.weight).toBe(0.2);
    expect(edge.confidence).toBe(DEFAULT_EDGE_CONFIDENCE);
  });

  it('allows parallel edges between the same endpoints when types differ', () => {
    const base = {
      source: 'n1',
      target: 'n2',
      weight: DEFAULT_EDGE_WEIGHT,
      confidence: 0.9,
    };
    const first = normalizeEdgeInput({
      id: 'e-a',
      type: 'knows',
      ...base,
    });
    const second = normalizeEdgeInput({
      id: 'e-b',
      type: 'works_with',
      directed: false,
      ...base,
    });
    expect(first.source).toBe(second.source);
    expect(first.target).toBe(second.target);
    expect(first.id).not.toBe(second.id);
    expect(second.directed).toBe(false);
  });

  it('builds snapshots with schema version metadata', () => {
    const snapshot = normalizeGraphSnapshotInput(
      {
        nodes: [{ id: 'n1', type: 'entity', label: 'A' }],
        edges: [
          {
            id: 'e1',
            source: 'n1',
            target: 'n1',
            type: 'self',
          },
        ],
      },
      { now: FIXED_NOW },
    );
    expect(snapshot.metadata.schemaVersion).toBe(GRAPH_MODEL_SCHEMA_VERSION);
    expect(snapshot.nodes).toHaveLength(1);
    expect(snapshot.edges[0]?.weight).toBe(DEFAULT_EDGE_WEIGHT);
  });
});
