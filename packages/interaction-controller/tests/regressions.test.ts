import { normalizeGraphSnapshotInput } from '@caeher/knowledge-graph-graph-model';
import {
  createSnapshotGraphQuerySource,
  type GraphQuerySource,
} from '@caeher/knowledge-graph-query-engine';
import { describe, expect, it, vi } from 'vitest';

import {
  communityAggregateNodeId,
  createInteractionController,
} from '../src/index.js';
import { chainGraph, richGraph, sampleGraph, withoutNode } from './fixtures.js';

const visible = (
  controller: ReturnType<typeof createInteractionController>,
): string[] => controller.project().snapshot.nodes.map((node) => node.id);

describe('interaction state', () => {
  it('notifies when the graph changes even if the state does not', async () => {
    const graph = sampleGraph();
    const controller = createInteractionController({ graph });
    const listener = vi.fn();
    controller.subscribe(listener);
    const before = controller.project();
    expect(controller.project()).toBe(before);
    controller.setGraph(withoutNode(graph, 'n-c'));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(controller.project()).not.toBe(before);

    const lazy = createInteractionController({
      source: createSnapshotGraphQuerySource({ snapshot: graph }),
    });
    lazy.subscribe(listener);
    await lazy.loadNeighbors(['n-a']);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('keeps the order of a path, also when serialized', async () => {
    const controller = createInteractionController({ graph: sampleGraph() });
    await controller.highlightPath('n-c', 'n-a');
    const path = ['n-c', 'n-b', 'n-a'];
    expect(controller.getSnapshot().highlightedPath).toEqual(path);
    controller.restore(controller.serialize());
    expect(controller.getSnapshot().highlightedPath).toEqual(path);
  });

  it('records only effective steps and keeps layout positions', () => {
    const controller = createInteractionController({ graph: sampleGraph() });
    controller.dispatch({ type: 'select', nodeIds: ['n-a'] });
    controller.dispatch({ type: 'select', nodeIds: ['n-a'] });
    controller.dispatch({ type: 'collapse', nodeIds: ['n-a'] });
    for (let x = 1; x < 500; x += 1) {
      controller.dispatch({ type: 'set-viewport', viewport: { x } });
    }
    controller.setPositions({ nodes: { 'n-a': { x: 1, y: 1 } } });
    expect(controller.back().viewport.x).toBe(0);
    expect(controller.back().selection).toEqual([]);
    expect(controller.getSnapshot().positions.nodes['n-a']).toEqual({
      x: 1,
      y: 1,
    });
    expect(controller.forward().selection).toEqual(['n-a']);
  });

  it('ignores answers that arrive after a newer request', async () => {
    const inner = createSnapshotGraphQuerySource({ snapshot: chainGraph(6) });
    let release = (): void => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    const source: GraphQuerySource = {
      ...inner,
      supportsNativeTraversal: false,
      getNeighbors: async (query) => {
        calls += 1;
        if (calls === 1) {
          await gate;
        }
        return inner.getNeighbors(query);
      },
    };
    const controller = createInteractionController({ source });
    const slow = controller.highlightNeighbors(['n-0']);
    await controller.highlightNeighbors(['n-5']);
    release();
    await slow;
    expect(controller.getSnapshot().highlightedNeighbors).toEqual(['n-4']);
  });

  it('discards aborted requests and keeps the projection identity', async () => {
    const controller = createInteractionController({ graph: sampleGraph() });
    const projection = controller.project();
    const abort = new AbortController();
    const { signal } = abort;
    const before = controller.getSnapshot();
    const requests = [
      controller.highlightNeighbors(['n-a'], { signal }),
      controller.highlightPath('n-a', 'n-c', { signal }),
      controller.loadNeighbors(['n-a'], { signal }),
    ];
    abort.abort();
    await Promise.all(requests);
    expect(controller.getSnapshot()).toBe(before);
    controller.dispatch({ type: 'hover', nodeId: 'n-a' });
    expect(controller.project()).toBe(projection);
    controller.dispatch({ type: 'hide', nodeIds: ['n-a'] });
    expect(controller.project()).not.toBe(projection);
  });

  it('does not deliver an old state after a newer one', () => {
    const controller = createInteractionController();
    const seen: number[] = [];
    controller.subscribe((state) => {
      if (state.depth === 2) {
        controller.dispatch({ type: 'set-depth', depth: 3 });
      }
    });
    controller.subscribe((state) => seen.push(state.depth));
    controller.dispatch({ type: 'set-depth', depth: 2 });
    expect(seen).toEqual([3]);
  });
});

describe('projection', () => {
  const graph = normalizeGraphSnapshotInput({
    nodes: ['a', 'b', 'c', 'd'].map((id) => ({ id, type: 't', label: id })),
    edges: [
      ['1', 'a', 'c', false],
      ['2', 'd', 'b', false],
      ['3', 'a', 'd', true],
      ['4', 'c', 'd', true],
      ['5', 'c', 'd', true],
    ].map(([id, source, target, directed]) => ({
      id: String(id),
      source: String(source),
      target: String(target),
      type: 'R',
      directed: directed === true,
    })),
    communities: [
      { id: 'ab', memberNodeIds: ['a', 'b'], properties: { level: 0 } },
      { id: 'cd', memberNodeIds: ['c', 'd'], properties: { level: 0 } },
      {
        id: 'top',
        memberNodeIds: ['a', 'b', 'c', 'd'],
        properties: { level: 1 },
      },
    ],
  });

  it('joins undirected relations and keeps direction and parallels', () => {
    const controller = createInteractionController({ graph });
    controller.collapseCommunity('ab');
    expect(
      controller
        .project()
        .snapshot.edges.filter((edge) => edge.id.length === 1),
    ).toHaveLength(2);
    controller.collapseCommunity('cd');
    expect(
      controller
        .project()
        .snapshot.edges.map((edge) => [edge.directed, edge.weight])
        .sort(),
    ).toEqual([
      [false, 2],
      [true, 1],
    ]);
  });

  it('handles nested communities', () => {
    const controller = createInteractionController({ graph });
    controller.dispatch({
      type: 'set-filters',
      filters: { communityIds: ['cd'] },
    });
    expect(visible(controller)).toEqual(['c', 'd']);
    controller.dispatch({ type: 'reset' });
    controller.collapseCommunity('ab');
    controller.collapseCommunity('top');
    expect(visible(controller)).toEqual([communityAggregateNodeId('top')]);
  });

  it('keeps positions of other collapsed communities when expanding', () => {
    const controller = createInteractionController({ graph: richGraph() });
    controller.setPositions({ nodes: { 'n-a': { x: 1, y: 1 } } });
    controller.collapseCommunity('comm-people');
    controller.collapseCommunity('comm-org');
    const org = communityAggregateNodeId('comm-org');
    controller.setPositions({ nodes: { [org]: { x: 9, y: 9 } } });
    controller.expandCommunity('comm-people');
    expect(controller.project().positions.nodes).toEqual({
      'n-a': { x: 1, y: 1 },
      [org]: { x: 9, y: 9 },
    });
  });

  it('shows the neighbors of expanded nodes in a local view', () => {
    const controller = createInteractionController({ graph: chainGraph(6) });
    controller.dispatch({ type: 'set-focus', nodeId: 'n-0' });
    controller.dispatch({ type: 'expand', nodeIds: ['n-1', 'n-2'] });
    expect(visible(controller)).toEqual(['n-0', 'n-1', 'n-2', 'n-3']);
  });
});
