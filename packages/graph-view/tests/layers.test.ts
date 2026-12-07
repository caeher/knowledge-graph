import { describe, expect, it } from 'vitest';

import {
  applyPositions,
  applyStyle,
  communityColor,
  createGraphView,
} from '../src/index.js';
import { sampleSnapshot } from './fixtures.js';

describe('independent view layers', () => {
  it('keeps elements, positions and visuals as separate layers', () => {
    const snapshot = sampleSnapshot();
    const view = createGraphView({
      snapshot,
      positions: { nodes: { 'n-a': { x: 10, y: 20 } } },
    });

    expect(view.elements.nodes.map((node) => node.id)).toEqual([
      'n-a',
      'n-b',
      'n-c',
    ]);
    expect(view.positions.nodes['n-a']).toEqual({ x: 10, y: 20 });
    expect(view.visuals.nodes['n-a']?.fill).toBe(
      communityColor('comm-alpha', 'light'),
    );
    expect(view.visuals.nodes['n-a']?.size).toBeTypeOf('number');
  });

  it('does not recompute positions or mutate the snapshot when restyling', () => {
    const snapshot = sampleSnapshot();
    const originalLabel = snapshot.nodes[0]?.label;
    const view = createGraphView({
      snapshot,
      positions: { nodes: { 'n-a': { x: 4, y: 8 }, 'n-b': { x: 1, y: 1 } } },
    });
    const styled = applyStyle(view, { theme: 'dark', colorBy: 'type' });

    expect(styled.positions).toBe(view.positions);
    expect(styled.elements).toBe(view.elements);
    expect(styled.positions.nodes['n-a']).toEqual({ x: 4, y: 8 });
    expect(styled.visuals).not.toBe(view.visuals);
    expect(styled.style.theme).toBe('dark');
    expect(view.style.theme).toBe('light');
    expect(snapshot.nodes[0]?.label).toBe(originalLabel);
    expect(snapshot.communities[0]?.id).toBe('comm-alpha');
  });

  it('applies positions without recomputing visuals or touching the graph', () => {
    const snapshot = sampleSnapshot();
    const view = createGraphView({ snapshot });
    const moved = applyPositions(view, {
      nodes: { 'n-a': { x: 100, y: 50, z: 2 } },
    });

    expect(moved.visuals).toBe(view.visuals);
    expect(moved.elements).toBe(view.elements);
    expect(moved.style).toBe(view.style);
    expect(moved.positions.nodes['n-a']).toEqual({ x: 100, y: 50, z: 2 });
    expect(view.positions.nodes['n-a']).toBeUndefined();
    expect(snapshot.nodes.map((node) => node.id)).toEqual([
      'n-a',
      'n-b',
      'n-c',
    ]);
  });

  it('copies elements so later snapshot edits do not leak into the view', () => {
    const snapshot = sampleSnapshot();
    const view = createGraphView({ snapshot });
    const mutable = snapshot.nodes as unknown as Array<{ label: string }>;
    mutable[0] = { ...mutable[0]!, label: 'mutated' };

    expect(view.elements.nodes[0]?.label).toBe('Ada');
  });
});
