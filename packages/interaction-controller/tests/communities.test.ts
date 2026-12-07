import { describe, expect, it } from 'vitest';

import {
  communityAggregateNodeId,
  createInteractionController,
} from '../src/index.js';
import { richGraph } from './fixtures.js';

describe('community collapse and expand', () => {
  it('contracts a community into an aggregate with summarized relations', () => {
    const graph = richGraph();
    const controller = createInteractionController({ graph });
    controller.setPositions({
      nodes: {
        'n-a': { x: 0, y: 0 },
        'n-b': { x: 2, y: 0 },
        'n-c': { x: 10, y: 0 },
      },
    });
    const before = structuredClone(graph);
    controller.collapseCommunity('comm-people');
    const projection = controller.project();
    const aggregateId = communityAggregateNodeId('comm-people');
    expect(projection.snapshot.nodes.map((node) => node.id).sort()).toEqual([
      aggregateId,
      'n-c',
      'n-d',
      'n-e',
    ]);
    expect(projection.aggregatedNodeIds).toEqual([aggregateId]);
    expect(
      projection.snapshot.nodes.find((node) => node.id === aggregateId)?.type,
    ).toBe('community');
    expect(
      projection.snapshot.edges.some(
        (edge) => edge.source === 'n-a' || edge.target === 'n-a',
      ),
    ).toBe(false);
    const summarized = projection.snapshot.edges.find(
      (edge) => edge.source === aggregateId && edge.target === 'n-c',
    );
    expect(summarized).toBeDefined();
    expect(summarized?.type).toBe('WORKS_AT');
    expect(summarized?.weight).toBe(2);
    for (const edge of projection.snapshot.edges) {
      const ids = new Set(projection.snapshot.nodes.map((node) => node.id));
      expect(ids.has(edge.source)).toBe(true);
      expect(ids.has(edge.target)).toBe(true);
    }
    expect(projection.positions.nodes[aggregateId]).toEqual({ x: 1, y: 0 });
    expect(graph).toEqual(before);
  });

  it('restores the previous view including positions after expand', () => {
    const controller = createInteractionController({ graph: richGraph() });
    const positions = {
      nodes: {
        'n-a': { x: 1, y: 2 },
        'n-b': { x: 3, y: 4 },
        'n-c': { x: 5, y: 6 },
        'n-d': { x: 7, y: 8 },
        'n-e': { x: 9, y: 10 },
      },
    };
    controller.setPositions(positions);
    controller.dispatch({
      type: 'set-viewport',
      viewport: { x: 10, y: 20, zoom: 2 },
    });
    controller.collapseCommunity('comm-people');
    controller.setPositions({
      nodes: {
        [communityAggregateNodeId('comm-people')]: { x: 100, y: 100 },
      },
    });
    controller.dispatch({ type: 'set-viewport', viewport: { zoom: 8 } });
    expect(controller.getSnapshot().viewport.zoom).toBe(8);
    expect(
      controller.project().snapshot.nodes.some((node) => node.id === 'n-a'),
    ).toBe(false);

    controller.expandCommunity('comm-people');
    const state = controller.getSnapshot();
    expect(state.collapsedCommunityIds).toEqual([]);
    expect(state.positions.nodes['n-a']).toEqual({ x: 1, y: 2 });
    expect(state.positions.nodes['n-b']).toEqual({ x: 3, y: 4 });
    expect(state.positions.nodes['n-c']).toEqual({ x: 5, y: 6 });
    expect(state.viewport).toEqual({ x: 10, y: 20, zoom: 2 });
    const projection = controller.project();
    expect(projection.positions.nodes['n-a']).toEqual({ x: 1, y: 2 });
    expect(projection.positions.nodes['n-b']).toEqual({ x: 3, y: 4 });
    expect(projection.aggregatedNodeIds).toEqual([]);
    expect(projection.snapshot.nodes.map((node) => node.id).sort()).toEqual([
      'n-a',
      'n-b',
      'n-c',
      'n-d',
      'n-e',
    ]);
    const visible = new Set(projection.snapshot.nodes.map((node) => node.id));
    for (const edge of projection.snapshot.edges) {
      expect(visible.has(edge.source)).toBe(true);
      expect(visible.has(edge.target)).toBe(true);
    }
  });
});
