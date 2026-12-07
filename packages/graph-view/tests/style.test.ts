import { describe, expect, it } from 'vitest';

import {
  applyStyle,
  communityColor,
  createGraphView,
  DARK_COMMUNITY_PALETTE,
  LIGHT_COMMUNITY_PALETTE,
  scaleNumber,
  typeColor,
} from '../src/index.js';
import { sampleSnapshot } from './fixtures.js';

describe('style rules and palettes', () => {
  it('sizes nodes by a metric with linear, log and quantile scales', () => {
    const snapshot = sampleSnapshot();
    const linear = createGraphView({
      snapshot,
      nodeMetrics: {
        'n-a': { degree: 1 },
        'n-b': { degree: 10 },
        'n-c': { degree: 100 },
      },
      style: {
        sizeMetric: 'degree',
        sizeScale: 'linear',
        minNodeSize: 10,
        maxNodeSize: 20,
      },
    });
    const logView = applyStyle(linear, { sizeScale: 'log' });
    const quantile = applyStyle(linear, { sizeScale: 'quantile' });

    expect(linear.visuals.nodes['n-a']?.size).toBe(10);
    expect(linear.visuals.nodes['n-c']?.size).toBe(20);
    expect(linear.visuals.nodes['n-b']?.size).toBeGreaterThan(10);
    expect(linear.visuals.nodes['n-b']?.size).toBeLessThan(20);

    expect(logView.visuals.nodes['n-a']?.size).toBe(10);
    expect(logView.visuals.nodes['n-c']?.size).toBe(20);
    expect(logView.visuals.nodes['n-b']?.size).not.toBe(
      linear.visuals.nodes['n-b']?.size,
    );

    expect(quantile.visuals.nodes['n-a']?.size).toBe(10);
    expect(quantile.visuals.nodes['n-c']?.size).toBe(20);
    expect(scaleNumber(10, [1, 10, 100], 'log', 0, 1)).toBeGreaterThan(
      scaleNumber(10, [1, 10, 100], 'linear', 0, 1),
    );
  });

  it('colors nodes by community or by type', () => {
    const view = createGraphView({ snapshot: sampleSnapshot() });
    const byType = applyStyle(view, { colorBy: 'type' });

    expect(view.visuals.nodes['n-a']?.fill).toBe(
      communityColor('comm-alpha', 'light'),
    );
    expect(view.visuals.nodes['n-b']?.fill).toBe(
      communityColor('comm-alpha', 'light'),
    );
    expect(view.visuals.nodes['n-c']?.fill).not.toBe(
      view.visuals.nodes['n-a']?.fill,
    );
    expect(byType.visuals.nodes['n-a']?.fill).toBe(
      typeColor('person', 'light'),
    );
    expect(byType.visuals.nodes['n-c']?.fill).toBe(typeColor('org', 'light'));
  });

  it('keeps community color when membership changes but the id stays', () => {
    const first = createGraphView({ snapshot: sampleSnapshot() });
    const recomputed = createGraphView({
      snapshot: sampleSnapshot({ extraNode: true }),
    });

    expect(recomputed.elements.communities[0]?.id).toBe('comm-alpha');
    expect(first.visuals.nodes['n-a']?.fill).toBe(
      recomputed.visuals.nodes['n-a']?.fill,
    );
    expect(first.visuals.nodes['n-a']?.fill).toBe(
      communityColor('comm-alpha', 'light'),
    );
  });

  it('uses distinct light and dark palettes with a stable id index', () => {
    const light = createGraphView({ snapshot: sampleSnapshot() });
    const dark = applyStyle(light, { theme: 'dark' });
    const fillLight = light.visuals.nodes['n-a']?.fill;
    const fillDark = dark.visuals.nodes['n-a']?.fill;

    expect(LIGHT_COMMUNITY_PALETTE).toContain(fillLight);
    expect(DARK_COMMUNITY_PALETTE).toContain(fillDark);
    expect(fillLight).not.toBe(fillDark);
    expect(communityColor('comm-alpha', 'light')).toBe(fillLight);
    expect(communityColor('comm-alpha', 'dark')).toBe(fillDark);
  });

  it('draws solid or dashed strokes and thickness from weight', () => {
    const view = createGraphView({ snapshot: sampleSnapshot() });
    const directed = view.visuals.edges['e-ab'];
    const undirected = view.visuals.edges['e-bc'];

    expect(directed?.strokeStyle).toBe('solid');
    expect(undirected?.strokeStyle).toBe('dashed');
    expect(undirected?.thickness).toBeGreaterThan(directed?.thickness ?? 0);

    const uniform = applyStyle(view, { thicknessByWeight: false });
    expect(uniform.visuals.edges['e-ab']?.thickness).toBe(
      uniform.visuals.edges['e-bc']?.thickness,
    );

    const allSolid = applyStyle(view, { dashedUndirected: false });
    expect(allSolid.visuals.edges['e-bc']?.strokeStyle).toBe('solid');
  });

  it('toggles node and edge labels', () => {
    const view = createGraphView({ snapshot: sampleSnapshot() });
    expect(view.visuals.nodes['n-a']?.label).toBe('Ada');
    expect(view.visuals.edges['e-ab']?.label).toBeUndefined();

    const withEdgeLabels = applyStyle(view, { showEdgeLabels: true });
    expect(withEdgeLabels.visuals.edges['e-ab']?.label).toBe('KNOWS');

    const unlabeled = applyStyle(view, { showNodeLabels: false });
    expect(unlabeled.visuals.nodes['n-a']?.label).toBeUndefined();
  });

  it('gives ties the same size and the largest value the maximum', () => {
    expect(scaleNumber(5, [1, 5, 5], 'quantile', 0, 1)).toBe(1);
    expect(scaleNumber(1, [1, 1], 'quantile', 0, 1)).toBe(0.5);
  });

  it('reads metrics stored by graph.analyze and colors by the top level', () => {
    const snapshot = sampleSnapshot();
    const [first] = snapshot.communities;
    const view = createGraphView({
      snapshot: {
        ...snapshot,
        nodes: snapshot.nodes.map((node, index) => ({
          ...node,
          metadata: { analytics: { pagerank: { value: index } } },
        })),
        communities: [
          ...snapshot.communities,
          {
            ...first!,
            id: 'z-top',
            memberNodeIds: snapshot.nodes.map((node) => node.id),
            properties: { level: 1 },
          },
        ],
      },
      style: { sizeMetric: 'pagerank', minNodeSize: 1, maxNodeSize: 3 },
    });
    expect(view.visuals.nodes['n-b']?.size).toBe(2);
    expect(
      new Set(view.elements.nodes.map((node) => node.communityId)),
    ).toEqual(new Set(['z-top']));
  });
});
