import { describe, expect, it } from 'vitest';

import {
  communityAggregateNodeId,
  createInteractionController,
} from '../src/index.js';
import { richGraph, sampleGraph } from './fixtures.js';
import type { InteractionProjection } from '../src/index.js';

function nodeIds(projection: InteractionProjection): string[] {
  return projection.snapshot.nodes.map((node) => node.id).sort();
}

function edgeIds(projection: InteractionProjection): string[] {
  return projection.snapshot.edges.map((edge) => edge.id).sort();
}

function assertNoDanglingRelation(projection: InteractionProjection): void {
  const visible = new Set(projection.snapshot.nodes.map((node) => node.id));
  for (const edge of projection.snapshot.edges) {
    expect(visible.has(edge.source)).toBe(true);
    expect(visible.has(edge.target)).toBe(true);
  }
}

describe('visible projection', () => {
  it('does not modify the original graph', () => {
    const graph = richGraph();
    const originalNodes = graph.nodes;
    const originalEdges = graph.edges;
    const originalCommunities = graph.communities;
    const before = structuredClone(graph);
    const controller = createInteractionController({ graph });
    controller.dispatch({
      type: 'set-filters',
      filters: { nodeTypes: ['person'] },
    });
    controller.collapseCommunity('comm-people');
    const projection = controller.project();
    expect(graph.nodes).toBe(originalNodes);
    expect(graph.edges).toBe(originalEdges);
    expect(graph.communities).toBe(originalCommunities);
    expect(graph).toEqual(before);
    expect(projection.snapshot).not.toBe(graph);
    expect(projection.snapshot.nodes).not.toBe(graph.nodes);
    assertNoDanglingRelation(projection);
  });

  it('never delivers a relation with a hidden endpoint', () => {
    const controller = createInteractionController({ graph: sampleGraph() });
    controller.dispatch({ type: 'hide', nodeIds: ['n-b'] });
    const projection = controller.project();
    expect(nodeIds(projection)).toEqual(['n-a', 'n-c']);
    expect(projection.snapshot.edges).toEqual([]);
    assertNoDanglingRelation(projection);
  });

  it('filters by node type, relation type, community, weight, confidence and origin', () => {
    const graph = richGraph();
    const byType = createInteractionController({ graph });
    byType.dispatch({
      type: 'set-filters',
      filters: { nodeTypes: ['person'] },
    });
    expect(nodeIds(byType.project())).toEqual(['n-a', 'n-b', 'n-e']);
    assertNoDanglingRelation(byType.project());

    const byEdge = createInteractionController({ graph });
    byEdge.dispatch({
      type: 'set-filters',
      filters: { edgeTypes: ['WORKS_AT'] },
    });
    expect(edgeIds(byEdge.project())).toEqual(['e-bc']);
    assertNoDanglingRelation(byEdge.project());

    const byCommunity = createInteractionController({ graph });
    byCommunity.dispatch({
      type: 'set-filters',
      filters: { communityIds: ['comm-people'] },
    });
    expect(nodeIds(byCommunity.project())).toEqual(['n-a', 'n-b']);
    expect(edgeIds(byCommunity.project())).toEqual(['e-ab']);
    assertNoDanglingRelation(byCommunity.project());

    const byWeight = createInteractionController({ graph });
    byWeight.dispatch({
      type: 'set-filters',
      filters: { weight: { min: 2 } },
    });
    expect(nodeIds(byWeight.project())).toEqual(['n-a', 'n-c']);
    expect(byWeight.project().snapshot.edges).toEqual([]);
    assertNoDanglingRelation(byWeight.project());

    const byConfidence = createInteractionController({ graph });
    byConfidence.dispatch({
      type: 'set-filters',
      filters: { confidence: { min: 0.85 } },
    });
    expect(edgeIds(byConfidence.project())).toEqual(['e-ab']);
    assertNoDanglingRelation(byConfidence.project());

    const byOrigin = createInteractionController({ graph });
    byOrigin.dispatch({
      type: 'set-filters',
      filters: { origins: ['explicit'] },
    });
    expect(nodeIds(byOrigin.project())).toEqual(['n-a', 'n-d', 'n-e']);
    expect(edgeIds(byOrigin.project())).toEqual([]);
    assertNoDanglingRelation(byOrigin.project());
  });

  it('shows a local neighborhood around a node at the configured depth', () => {
    const controller = createInteractionController({ graph: richGraph() });
    controller.dispatch({ type: 'set-focus', nodeId: 'n-a' });
    controller.dispatch({ type: 'set-depth', depth: 1 });
    const depthOne = controller.project();
    expect(nodeIds(depthOne)).toEqual(['n-a', 'n-b']);
    expect(edgeIds(depthOne)).toEqual(['e-ab']);
    assertNoDanglingRelation(depthOne);

    controller.dispatch({ type: 'set-depth', depth: 2 });
    const depthTwo = controller.project();
    expect(nodeIds(depthTwo)).toEqual(['n-a', 'n-b', 'n-c']);
    assertNoDanglingRelation(depthTwo);
  });

  it('hides isolated nodes and inter-community edges when asked', () => {
    const controller = createInteractionController({ graph: richGraph() });
    controller.dispatch({ type: 'set-show-isolated-nodes', show: false });
    expect(nodeIds(controller.project())).toEqual(['n-a', 'n-b', 'n-c', 'n-e']);
    assertNoDanglingRelation(controller.project());

    controller.dispatch({
      type: 'set-show-inter-community-edges',
      show: false,
    });
    const projection = controller.project();
    expect(edgeIds(projection)).toEqual(['e-ab', 'e-ce']);
    expect(nodeIds(projection)).toEqual(['n-a', 'n-b', 'n-c', 'n-e']);
    assertNoDanglingRelation(projection);
  });

  it('round-trips projection-related state', () => {
    const controller = createInteractionController({ graph: richGraph() });
    controller.setPositions({ nodes: { 'n-a': { x: 1, y: 2 } } });
    controller.dispatch({ type: 'set-focus', nodeId: 'n-a' });
    controller.collapseCommunity('comm-people');
    const json = controller.serialize();
    const clone = createInteractionController({ graph: richGraph() });
    clone.restore(json);
    expect(clone.getSnapshot().focusNodeId).toBe('n-a');
    expect(clone.getSnapshot().collapsedCommunityIds).toEqual(['comm-people']);
    expect(clone.getSnapshot().positions.nodes['n-a']).toEqual({ x: 1, y: 2 });
    expect(nodeIds(clone.project())).toEqual(nodeIds(controller.project()));
    expect(clone.project().aggregatedNodeIds).toEqual([
      communityAggregateNodeId('comm-people'),
    ]);
  });
});
