import { describe, expect, it } from 'vitest';

import { createInteractionController } from '../src/index.js';
import { chainGraph, trackingSource } from './fixtures.js';

describe('on-demand neighborhood loading', () => {
  it('explores a graph without loading it fully into the projection', async () => {
    const graph = chainGraph(8);
    const { source, loadedNodeIds } = trackingSource(graph);
    const controller = createInteractionController({ source });
    controller.dispatch({ type: 'set-focus', nodeId: 'n-0' });
    controller.dispatch({ type: 'set-depth', depth: 1 });
    await controller.loadNeighbors(['n-0']);
    const projection = controller.project();
    expect(projection.snapshot.nodes.map((node) => node.id).sort()).toEqual([
      'n-0',
      'n-1',
    ]);
    expect(projection.snapshot.edges.map((edge) => edge.id)).toEqual(['e-0']);
    expect(projection.snapshot.nodes.length).toBeLessThan(graph.nodes.length);
    expect(loadedNodeIds.has('n-7')).toBe(false);
    expect(loadedNodeIds.has('n-0')).toBe(true);
    expect(loadedNodeIds.has('n-1')).toBe(true);
    const visible = new Set(projection.snapshot.nodes.map((node) => node.id));
    for (const edge of projection.snapshot.edges) {
      expect(visible.has(edge.source)).toBe(true);
      expect(visible.has(edge.target)).toBe(true);
    }
  });

  it('grows the working set when more neighbors are requested', async () => {
    const graph = chainGraph(8);
    const { source } = trackingSource(graph);
    const controller = createInteractionController({ source });
    controller.dispatch({ type: 'set-depth', depth: 1 });
    await controller.loadNeighbors(['n-0']);
    expect(controller.project().snapshot.nodes).toHaveLength(2);
    await controller.loadNeighbors(['n-1']);
    expect(
      controller
        .project()
        .snapshot.nodes.map((node) => node.id)
        .sort(),
    ).toEqual(['n-0', 'n-1', 'n-2']);
    const visible = new Set(
      controller.project().snapshot.nodes.map((node) => node.id),
    );
    for (const edge of controller.project().snapshot.edges) {
      expect(visible.has(edge.source)).toBe(true);
      expect(visible.has(edge.target)).toBe(true);
    }
  });
});
