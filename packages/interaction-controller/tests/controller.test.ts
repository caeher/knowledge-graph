import { describe, expect, it, vi } from 'vitest';

import { createInteractionController } from '../src/index.js';
import { sampleGraph } from './fixtures.js';

describe('interaction controller', () => {
  it('holds selection, hover, expanded, hidden, filters, community, search, depth, paths and viewport', () => {
    const controller = createInteractionController({ graph: sampleGraph() });
    controller.batch([
      { type: 'select', nodeIds: ['n-b', 'n-a'] },
      { type: 'hover', nodeId: 'n-c' },
      { type: 'expand', nodeIds: ['n-a'] },
      { type: 'hide', nodeIds: ['n-c'] },
      {
        type: 'set-filters',
        filters: { nodeTypes: ['person'], nodeIds: ['n-a'], query: 'ada' },
      },
      { type: 'set-active-community', communityId: 'comm-people' },
      { type: 'set-search-results', nodeIds: ['n-a'] },
      { type: 'set-depth', depth: 2 },
      { type: 'highlight-path', nodeIds: ['n-a', 'n-b'] },
      { type: 'set-viewport', viewport: { x: 10, y: 20, zoom: 1.5 } },
    ]);
    const state = controller.getSnapshot();
    expect(state.selection).toEqual(['n-a', 'n-b']);
    expect(state.hoveredNodeId).toBe('n-c');
    expect(state.expandedNodeIds).toEqual(['n-a']);
    expect(state.hiddenNodeIds).toEqual(['n-c']);
    expect(state.filters.nodeTypes).toEqual(['person']);
    expect(state.activeCommunityId).toBe('comm-people');
    expect(state.searchResults).toEqual(['n-a']);
    expect(state.depth).toBe(2);
    expect(state.highlightedPath).toEqual(['n-a', 'n-b']);
    expect(state.viewport).toEqual({ x: 10, y: 20, zoom: 1.5 });
  });

  it('notifies subscribers once for a batched group of actions', () => {
    const controller = createInteractionController();
    const listener = vi.fn();
    controller.subscribe(listener);
    controller.batch([
      { type: 'select', nodeIds: ['n-a'] },
      { type: 'set-viewport', viewport: { zoom: 2 } },
    ]);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0]?.[0].selection).toEqual(['n-a']);
    expect(listener.mock.calls[0]?.[0].viewport.zoom).toBe(2);
  });

  it('keeps getSnapshot and selection references stable when unchanged', () => {
    const controller = createInteractionController();
    controller.dispatch({ type: 'select', nodeIds: ['n-a'] });
    const first = controller.getSnapshot();
    controller.dispatch({ type: 'select', nodeIds: ['n-a'] });
    const second = controller.getSnapshot();
    expect(second).toBe(first);
    expect(second.selection).toBe(first.selection);
    controller.dispatch({ type: 'hover', nodeId: 'n-b' });
    const third = controller.getSnapshot();
    expect(third).not.toBe(second);
    expect(third.selection).toBe(second.selection);
  });

  it('highlights neighbors and shortest paths from the bound graph', async () => {
    const controller = createInteractionController({ graph: sampleGraph() });
    controller.dispatch({ type: 'select', nodeIds: ['n-a'] });
    await controller.highlightNeighbors();
    expect(controller.getSnapshot().highlightedNeighbors).toEqual(['n-b']);
    await controller.highlightPath('n-a', 'n-c');
    expect(controller.getSnapshot().highlightedPath).toEqual([
      'n-a',
      'n-b',
      'n-c',
    ]);
  });

  it('searches labels without a framework', () => {
    const controller = createInteractionController({ graph: sampleGraph() });
    controller.search('love');
    expect(controller.getSnapshot().searchResults).toEqual(['n-a']);
    expect(controller.getSnapshot().filters.query).toBe('love');
  });
});
