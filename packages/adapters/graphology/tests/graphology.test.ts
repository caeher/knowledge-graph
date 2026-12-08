import {
  adapterFixture,
  ADAPTER_FIXTURE_POSITIONS,
} from '@caeher/knowledge-graph-adapter-core/testing';
import { normalizeGraphSnapshotInput } from '@caeher/knowledge-graph-graph-model';
import {
  applyPositions,
  createGraphView,
  diffGraphViews,
} from '@caeher/knowledge-graph-graph-view';
import { MultiGraph } from 'graphology';
import { describe, expect, it, vi } from 'vitest';

import {
  applyViewDiff,
  graphologyToSnapshot,
  snapshotToGraphology,
  viewElementsFromGraphology,
  viewToGraphology,
  type SnapshotGraph,
} from '../src/index.js';

describe('modelo de datos', () => {
  it('conserva el snapshot completo en la ida y vuelta', () => {
    const snapshot = normalizeGraphSnapshotInput({
      ...adapterFixture(),
      metadata: { properties: { origen: 'prueba' } },
    });
    expect(graphologyToSnapshot(snapshotToGraphology(snapshot))).toEqual(
      snapshot,
    );
  });

  it('distingue relaciones paralelas, no dirigidas y bucles', () => {
    const graph = snapshotToGraphology(adapterFixture());
    expect(graph.outEdges('a', 'b').sort()).toEqual(['ab-1', 'ab-2']);
    expect(graph.outEdges('b', 'a')).toEqual(['ba']);
    expect(graph.undirectedEdges('b', 'c')).toEqual(['bc']);
    expect(graph.selfLoopCount).toBe(1);
  });

  it('acepta grafos creados por otras herramientas', () => {
    const graph = new MultiGraph();
    graph.addNode('x');
    graph.addNode('y', { label: 'Y' });
    graph.addUndirectedEdgeWithKey('xy', 'x', 'y');
    const snapshot = graphologyToSnapshot(graph as unknown as SnapshotGraph);
    expect(snapshot.nodes).toMatchObject([
      { id: 'x', type: 'node', label: 'x' },
      { id: 'y', type: 'node', label: 'Y' },
    ]);
    expect(snapshot.edges).toMatchObject([
      { id: 'xy', type: 'LINK', directed: false },
    ]);
  });
});

describe('vista', () => {
  const view = createGraphView({
    snapshot: adapterFixture(),
    positions: ADAPTER_FIXTURE_POSITIONS,
  });

  it('recupera elementos y posiciones', () => {
    const { elements, positions } = viewElementsFromGraphology(
      viewToGraphology(view),
    );
    // Graphology devuelve las relaciones en orden de inserción, no el del snapshot.
    expect(elements).toEqual({
      ...view.elements,
      edges: expect.arrayContaining([...view.elements.edges]),
    });
    expect(elements.edges).toHaveLength(view.elements.edges.length);
    expect(positions).toEqual(view.positions);
  });

  it('mover un nodo solo modifica sus atributos', () => {
    const graph = viewToGraphology(view);
    const structural = vi.fn();
    const updated = vi.fn();
    graph.on('nodeAdded', structural);
    graph.on('nodeDropped', structural);
    graph.on('edgeAdded', structural);
    graph.on('edgeDropped', structural);
    graph.on('nodeAttributesUpdated', updated);
    const moved = applyPositions(view, {
      nodes: { ...view.positions.nodes, a: { x: 9, y: 9, z: 3 } },
    });
    applyViewDiff(graph, moved, diffGraphViews(view, moved));
    expect(graph.getNodeAttributes('a')).toMatchObject({ x: 9, y: 9, z: 3 });
    expect(structural).not.toHaveBeenCalled();
    expect(updated).toHaveBeenCalledTimes(1);
  });
});
