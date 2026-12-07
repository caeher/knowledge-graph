import { describe, expect, it } from 'vitest';

import { createInteractionController } from '../src/index.js';
import { sampleGraph, withoutNode } from './fixtures.js';

describe('graph pruning, history and serialization', () => {
  it('drops a removed node from selection and filters', () => {
    const graph = sampleGraph();
    const controller = createInteractionController({ graph });
    controller.dispatch({ type: 'select', nodeIds: ['n-a', 'n-b'] });
    controller.dispatch({
      type: 'set-filters',
      filters: { nodeIds: ['n-a', 'n-c'], communityIds: ['comm-people'] },
    });
    controller.dispatch({ type: 'hover', nodeId: 'n-a' });
    controller.dispatch({ type: 'expand', nodeIds: ['n-a'] });
    controller.dispatch({ type: 'hide', nodeIds: ['n-a'] });
    controller.setGraph(withoutNode(graph, 'n-a'));
    const state = controller.getSnapshot();
    expect(state.selection).toEqual(['n-b']);
    expect(state.filters.nodeIds).toEqual(['n-c']);
    expect(state.hoveredNodeId).toBeNull();
    expect(state.expandedNodeIds).toEqual([]);
    expect(state.hiddenNodeIds).toEqual([]);
    expect(state.filters.communityIds).toEqual(['comm-people']);
  });

  it('walks back and forward through navigation history', () => {
    const controller = createInteractionController();
    controller.dispatch({ type: 'select', nodeIds: ['n-a'] });
    controller.dispatch({ type: 'set-viewport', viewport: { zoom: 2 } });
    expect(controller.getSnapshot().viewport.zoom).toBe(2);
    controller.back();
    expect(controller.getSnapshot().selection).toEqual(['n-a']);
    expect(controller.getSnapshot().viewport.zoom).toBe(1);
    controller.back();
    expect(controller.getSnapshot().selection).toEqual([]);
    controller.forward();
    expect(controller.getSnapshot().selection).toEqual(['n-a']);
  });

  it('round-trips a serializable view', () => {
    const controller = createInteractionController({ graph: sampleGraph() });
    controller.dispatch({ type: 'select', nodeIds: ['n-b'] });
    controller.dispatch({
      type: 'set-viewport',
      viewport: { x: 4, zoom: 0.5 },
    });
    const json = controller.serialize();
    const clone = createInteractionController({ graph: sampleGraph() });
    clone.restore(json);
    expect(clone.getSnapshot().selection).toEqual(['n-b']);
    expect(clone.getSnapshot().viewport).toEqual({ x: 4, y: 0, zoom: 0.5 });
    expect(JSON.parse(json).version).toBe(1);
  });
});
