import { normalizeGraphSnapshotInput } from '@caeher/knowledge-graph-graph-model';
import { describe, expect, it } from 'vitest';

import { nextNode } from '@/lib/keyboard';
import { createPlaygroundView, DEFAULT_SETTINGS } from '@/lib/view-settings';

const snapshot = normalizeGraphSnapshotInput({
  nodes: ['a', 'b', 'c', 'd'].map((id) => ({ id, type: 'concept', label: id })),
  edges: [
    {
      id: 'explicit',
      source: 'a',
      target: 'b',
      type: 'KNOWS',
      provenance: [{ origin: 'manual' }],
    },
    {
      id: 'inferred',
      source: 'a',
      target: 'c',
      type: 'KNOWS',
      provenance: [{ origin: 'inferred' }],
    },
    {
      id: 'both',
      source: 'b',
      target: 'c',
      type: 'KNOWS',
      provenance: [{ origin: 'inferred' }, { origin: 'explicit' }],
    },
  ],
});
const positions = {
  nodes: {
    a: { x: 0, y: 0 },
    b: { x: 100, y: 0 },
    c: { x: 0, y: 100 },
    d: { x: 80, y: 5 },
  },
};

describe('vista del playground', () => {
  it('distingue lo inferido sin depender del color', () => {
    const { edges } = createPlaygroundView(
      { snapshot, positions, aggregatedNodeIds: [] },
      { ...DEFAULT_SETTINGS, showEdgeLabels: true },
    ).visuals;
    expect(edges['inferred']).toMatchObject({ strokeStyle: 'dashed' });
    expect(edges['inferred']!.label).toMatch(/^≈ /);
    expect(edges['explicit']).toMatchObject({ strokeStyle: 'solid' });
    // Una sola fuente explícita basta para no considerarla inferida.
    expect(edges['both']).toMatchObject({ strokeStyle: 'solid' });
  });

  it('las flechas llevan al vecino en esa dirección', () => {
    expect(nextNode('ArrowRight', snapshot, positions, 'a')).toBe('b');
    expect(nextNode('ArrowDown', snapshot, positions, 'a')).toBe('c');
    expect(nextNode('ArrowUp', snapshot, positions, 'a')).toBeUndefined();
    expect(nextNode('ArrowUp', snapshot, positions, undefined)).not.toBe('d');
  });
});
