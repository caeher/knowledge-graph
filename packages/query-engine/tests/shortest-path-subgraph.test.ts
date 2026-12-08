import {
  normalizeEdgeInput,
  normalizeGraphSnapshotInput,
  normalizeNodeInput,
} from '@caeher/knowledge-graph-graph-model';
import { describe, expect, it } from 'vitest';

import {
  createGraphQueryEngine,
  createSnapshotGraphQuerySource,
  extractSubgraphFromSnapshot,
} from '../src/index.js';

describe('shortest path and subgraph', () => {
  const snapshot = normalizeGraphSnapshotInput({
    nodes: ['n-a', 'n-b', 'n-c', 'n-d'].map((id) =>
      normalizeNodeInput({ id, type: 'entity', label: id }),
    ),
    edges: [
      normalizeEdgeInput({
        id: 'e-ab',
        source: 'n-a',
        target: 'n-b',
        type: 'LINK',
      }),
      normalizeEdgeInput({
        id: 'e-bc',
        source: 'n-b',
        target: 'n-c',
        type: 'LINK',
      }),
      normalizeEdgeInput({
        id: 'e-ad',
        source: 'n-a',
        target: 'n-d',
        type: 'LINK',
      }),
      normalizeEdgeInput({
        id: 'e-dc',
        source: 'n-d',
        target: 'n-c',
        type: 'LINK',
      }),
    ],
  });

  it('encuentra la ruta más corta sin pesos', async () => {
    const engine = createGraphQueryEngine(
      createSnapshotGraphQuerySource({ snapshot }),
    );
    const path = await engine.shortestPath({
      fromNodeId: 'n-a',
      toNodeId: 'n-c',
    });
    expect(path?.nodeIds).toEqual(['n-a', 'n-b', 'n-c']);
    expect(path?.edges.map((edge) => edge.id)).toEqual(['e-ab', 'e-bc']);
  });

  it('extrae subgrafos con relaciones internas', () => {
    const subgraph = extractSubgraphFromSnapshot(snapshot, {
      nodeIds: ['n-a', 'n-b', 'n-d'],
    });
    expect(subgraph.nodes.map((node) => node.id).sort()).toEqual([
      'n-a',
      'n-b',
      'n-d',
    ]);
    expect(subgraph.edges.map((edge) => edge.id).sort()).toEqual([
      'e-ab',
      'e-ad',
    ]);
    expect(subgraph.edges.some((edge) => edge.id === 'e-bc')).toBe(false);
  });
});
