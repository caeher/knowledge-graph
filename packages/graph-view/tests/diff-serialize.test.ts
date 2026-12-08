import { describe, expect, it } from 'vitest';

import {
  applyPositions,
  applyStyle,
  createGraphView,
  deserializeGraphView,
  diffGraphViews,
  graphViewToJson,
  serializeGraphView,
} from '../src/index.js';
import { sampleSnapshot } from './fixtures.js';

describe('incremental diffs and serialization', () => {
  it('reports added, removed, moved and restyled elements', () => {
    const previous = createGraphView({
      snapshot: sampleSnapshot(),
      positions: { nodes: { 'n-a': { x: 0, y: 0 }, 'n-b': { x: 1, y: 1 } } },
    });
    const nextBase = createGraphView({
      snapshot: sampleSnapshot({ extraNode: true }),
      positions: {
        nodes: {
          'n-a': { x: 9, y: 0 },
          'n-b': { x: 1, y: 1 },
          'n-d': { x: 2, y: 2 },
        },
      },
    });
    const next = applyStyle(nextBase, { theme: 'dark' });
    const diff = diffGraphViews(previous, next);

    expect(diff.nodesAdded).toEqual(['n-d']);
    expect(diff.nodesRemoved).toEqual([]);
    expect(diff.nodesMoved).toEqual(['n-a']);
    expect(diff.nodesRestyled).toEqual(['n-a', 'n-b', 'n-c']);
    expect(diff.communitiesAdded).toEqual([]);
    expect(diff.communitiesRemoved).toEqual([]);
  });

  it('does not mark a node as moved when only style changes', () => {
    const view = createGraphView({
      snapshot: sampleSnapshot(),
      positions: { nodes: { 'n-a': { x: 3, y: 4 } } },
    });
    const styled = applyStyle(view, { colorBy: 'type' });
    const moved = applyPositions(view, {
      nodes: { 'n-a': { x: 3, y: 4 } },
    });
    const restyleDiff = diffGraphViews(view, styled);
    const samePosDiff = diffGraphViews(view, moved);

    expect(restyleDiff.nodesMoved).toEqual([]);
    expect(restyleDiff.nodesRestyled.length).toBeGreaterThan(0);
    expect(samePosDiff.nodesMoved).toEqual([]);
  });

  it('round-trips through JSON without functions or host objects', () => {
    const view = createGraphView({
      snapshot: sampleSnapshot(),
      positions: { nodes: { 'n-a': { x: 1.5, y: -2 } } },
      style: { theme: 'dark', showEdgeLabels: true },
    });
    const json = serializeGraphView(view);
    const parsed = deserializeGraphView(json);
    const asObject = graphViewToJson(view);

    expect(json).not.toMatch(/function|canvas|svg|webgl|document/i);
    expect(JSON.parse(json)).toEqual(JSON.parse(JSON.stringify(view)));
    expect(parsed.elements.nodes.map((node) => node.id)).toEqual(
      view.elements.nodes.map((node) => node.id),
    );
    expect(parsed.positions.nodes['n-a']).toEqual({ x: 1.5, y: -2 });
    expect(parsed.style.theme).toBe('dark');
    expect(parsed.visuals.nodes['n-a']?.fill).toBe(
      view.visuals.nodes['n-a']?.fill,
    );
    expect(asObject).toMatchObject({
      style: { theme: 'dark' },
    });
  });

  it('reports elements whose data changed under the same id', () => {
    const snapshot = sampleSnapshot();
    const previous = createGraphView({ snapshot });
    const next = createGraphView({
      snapshot: {
        ...snapshot,
        edges: snapshot.edges.map((edge) =>
          edge.id === 'e-ab' ? { ...edge, target: 'n-c' } : edge,
        ),
        nodes: snapshot.nodes.map((node) =>
          node.id === 'n-b' ? { ...node, type: 'robot' } : node,
        ),
      },
    });
    const diff = diffGraphViews(previous, next);
    expect(diff.edgesUpdated).toEqual(['e-ab']);
    expect(diff.edgesRestyled).toEqual([]);
    expect(diff.nodesUpdated).toEqual(['n-b']);
    expect(diff.communitiesUpdated).toEqual([]);
  });
});
