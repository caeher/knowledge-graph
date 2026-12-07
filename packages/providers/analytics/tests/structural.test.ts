import { expect, it } from 'vitest';
import * as fc from 'fast-check';

import { nearbyNonAdjacentPairs } from '../src/algorithms/link-prediction.js';
import { undirectedAdjacency } from '../src/algorithms/adjacency.js';
import { snapshotAnalyticsGraph } from '../src/analytics-graph.js';
import {
  analyzeNeighborhood,
  computeStructuralMetrics,
  createAnalyticsProvider,
  findWeightedPaths,
  predictLinks,
} from '../src/index.js';
import type { LinkPredictionMethod } from '../src/index.js';
import {
  DIRECTED_COMPONENTS_GRAPH,
  DISCONNECTED_GRAPH,
  LINK_GRAPH,
  PATH_GRAPH,
  STRUCTURE_GRAPH,
  referenceNetworkxLinks,
  referenceNetworkxPaths,
  referenceNetworkxStructure,
} from './networkx-reference.js';

const provider = createAnalyticsProvider();

const LINK_METHODS: readonly LinkPredictionMethod[] = [
  'common-neighbors',
  'jaccard',
  'adamic-adar',
  'resource-allocation',
];

it('coincide con NetworkX en densidad, agrupamiento y componentes', async () => {
  const undirected = { directed: false, useWeight: true };
  const reference = await referenceNetworkxStructure(
    STRUCTURE_GRAPH.nodes,
    STRUCTURE_GRAPH.edges,
    undirected,
  );
  const actual = computeStructuralMetrics(
    STRUCTURE_GRAPH.nodes,
    STRUCTURE_GRAPH.edges,
    undirected,
  );

  expect(actual.density).toBeCloseTo(reference.density, 8);
  expect(actual.averageClustering).toBeCloseTo(reference.averageClustering, 8);
  for (const [nodeId, value] of Object.entries(reference.clustering)) {
    expect(actual.clustering[nodeId]).toBeCloseTo(value, 8);
  }
  expect(actual.weaklyConnectedComponents).toEqual(
    reference.weaklyConnectedComponents,
  );
  expect(actual.stronglyConnectedComponents).toEqual(
    reference.stronglyConnectedComponents,
  );

  const directed = { directed: true, useWeight: false };
  const directedRef = await referenceNetworkxStructure(
    DIRECTED_COMPONENTS_GRAPH.nodes,
    DIRECTED_COMPONENTS_GRAPH.edges,
    directed,
  );
  const directedActual = computeStructuralMetrics(
    DIRECTED_COMPONENTS_GRAPH.nodes,
    DIRECTED_COMPONENTS_GRAPH.edges,
    directed,
  );
  expect(directedActual.density).toBeCloseTo(directedRef.density, 8);
  expect(directedActual.weaklyConnectedComponents).toEqual(
    directedRef.weaklyConnectedComponents,
  );
  expect(directedActual.stronglyConnectedComponents).toEqual(
    directedRef.stronglyConnectedComponents,
  );
  expect(directedActual.weaklyConnectedComponents).toEqual([
    ['a', 'b', 'c', 'd'],
  ]);
  expect(directedActual.stronglyConnectedComponents).toEqual([
    ['a', 'b', 'c'],
    ['d'],
  ]);
}, 60_000);

it('coincide con NetworkX en rutas ponderadas y K alternativas', async () => {
  const options = { directed: false, useWeight: true };
  const identity = await referenceNetworkxPaths(
    PATH_GRAPH.nodes,
    PATH_GRAPH.edges,
    'a',
    'c',
    2,
    'identity',
    options,
  );
  const actualIdentity = findWeightedPaths(PATH_GRAPH.nodes, PATH_GRAPH.edges, {
    ...options,
    source: 'a',
    target: 'c',
    k: 2,
    cost: 'identity',
  });
  expect(actualIdentity.map((path) => path.nodeIds)).toEqual(
    identity.paths.map((path) => path.nodeIds),
  );
  for (const [index, path] of actualIdentity.entries()) {
    expect(path.cost).toBeCloseTo(identity.paths[index]!.cost, 8);
  }

  const reciprocal = await referenceNetworkxPaths(
    PATH_GRAPH.nodes,
    PATH_GRAPH.edges,
    'a',
    'd',
    2,
    'reciprocal',
    options,
  );
  const actualReciprocal = findWeightedPaths(
    PATH_GRAPH.nodes,
    PATH_GRAPH.edges,
    {
      ...options,
      source: 'a',
      target: 'd',
      k: 2,
      cost: 'reciprocal',
    },
  );
  expect(actualReciprocal.map((path) => path.nodeIds)).toEqual(
    reciprocal.paths.map((path) => path.nodeIds),
  );
}, 60_000);

it('coincide con NetworkX en predicción de enlaces', async () => {
  const options = { directed: false, hops: 2 };
  for (const method of LINK_METHODS) {
    const reference = await referenceNetworkxLinks(
      LINK_GRAPH.nodes,
      LINK_GRAPH.edges,
      method,
      options,
    );
    const actual = predictLinks(LINK_GRAPH.nodes, LINK_GRAPH.edges, {
      ...options,
      method,
    });
    const actualScores: Record<string, number> = {};
    for (const suggestion of actual) {
      actualScores[`${suggestion.source}|${suggestion.target}`] =
        suggestion.score;
    }
    for (const [pair, score] of Object.entries(reference.scores)) {
      if (score <= 0) {
        expect(actualScores[pair]).toBeUndefined();
        continue;
      }
      expect(actualScores[pair]).toBeCloseTo(score, 8);
    }
  }
}, 60_000);

it('usa coste recíproco por defecto porque el peso expresa afinidad', () => {
  const identity = findWeightedPaths(PATH_GRAPH.nodes, PATH_GRAPH.edges, {
    directed: false,
    source: 'a',
    target: 'd',
    cost: 'identity',
  });
  const reciprocal = findWeightedPaths(PATH_GRAPH.nodes, PATH_GRAPH.edges, {
    directed: false,
    source: 'a',
    target: 'd',
  });
  expect(identity[0]?.nodeIds).toEqual(['a', 'd']);
  expect(reciprocal[0]?.nodeIds).not.toEqual(['a', 'd']);
  expect(reciprocal[0]?.nodeIds[0]).toBe('a');
  expect(reciprocal[0]?.nodeIds.at(-1)).toBe('d');
});

it('la predicción devuelve sugerencias y no crea relaciones', () => {
  const nodes = LINK_GRAPH.nodes.map((node) => ({ ...node }));
  const edges = LINK_GRAPH.edges.map((edge) => ({ ...edge }));
  const beforeNodes = structuredClone(nodes);
  const beforeEdges = structuredClone(edges);

  const suggestions = provider.predictLinks(nodes, edges, {
    directed: false,
    method: 'jaccard',
  });

  expect(suggestions.length).toBeGreaterThan(0);
  expect(suggestions.every((item) => item.method === 'jaccard')).toBe(true);
  expect(nodes).toEqual(beforeNodes);
  expect(edges).toEqual(beforeEdges);
  expect(edges).toHaveLength(LINK_GRAPH.edges.length);

  const existing = new Set(
    LINK_GRAPH.edges.map((edge) =>
      edge.source < edge.target
        ? `${edge.source}|${edge.target}`
        : `${edge.target}|${edge.source}`,
    ),
  );
  for (const suggestion of suggestions) {
    expect(existing.has(`${suggestion.source}|${suggestion.target}`)).toBe(
      false,
    );
  }
});

it('limita los candidatos a vecinos cercanos sin evaluar todos los pares', () => {
  const disconnected = predictLinks(
    DISCONNECTED_GRAPH.nodes,
    DISCONNECTED_GRAPH.edges,
    { directed: false, method: 'jaccard', hops: 2 },
  );
  expect(disconnected).toEqual([]);

  const twoCliques = {
    nodes: [
      { id: 'a' },
      { id: 'b' },
      { id: 'c' },
      { id: 'x' },
      { id: 'y' },
      { id: 'z' },
    ],
    edges: [
      { source: 'a', target: 'b', weight: 1 },
      { source: 'b', target: 'c', weight: 1 },
      { source: 'c', target: 'a', weight: 1 },
      { source: 'x', target: 'y', weight: 1 },
      { source: 'y', target: 'z', weight: 1 },
      { source: 'z', target: 'x', weight: 1 },
    ],
  };
  const graph = snapshotAnalyticsGraph(twoCliques.nodes, twoCliques.edges, {
    directed: false,
  });
  const pairs = nearbyNonAdjacentPairs(graph, 2, undirectedAdjacency(graph));
  expect(pairs).toEqual([]);
  expect(
    predictLinks(twoCliques.nodes, twoCliques.edges, { directed: false }),
  ).toEqual([]);

  const pathNodes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const pathEdges = [
    { source: 'a', target: 'b', weight: 1 },
    { source: 'b', target: 'c', weight: 1 },
    { source: 'c', target: 'd', weight: 1 },
  ];
  const pathGraph = snapshotAnalyticsGraph(pathNodes, pathEdges, {
    directed: false,
  });
  const nearby = nearbyNonAdjacentPairs(
    pathGraph,
    2,
    undirectedAdjacency(pathGraph),
  );
  expect(nearby).toEqual([
    ['a', 'c'],
    ['b', 'd'],
  ]);
  expect(nearby.some((pair) => pair[0] === 'a' && pair[1] === 'd')).toBe(false);
});

it('analiza el vecindario de un nodo', () => {
  const local = analyzeNeighborhood(
    STRUCTURE_GRAPH.nodes,
    STRUCTURE_GRAPH.edges,
    { nodeId: 'a', directed: false, hops: 1 },
  );
  expect(local?.neighbors).toEqual(['b', 'c']);
  expect(local?.degree).toBe(2);
  expect(local?.clustering).toBeGreaterThan(0);
  expect(local?.reachedNodeIds).toEqual(['b', 'c']);

  const twoHops = analyzeNeighborhood(
    STRUCTURE_GRAPH.nodes,
    STRUCTURE_GRAPH.edges,
    { nodeId: 'a', directed: false, hops: 2 },
  );
  expect(twoHops?.reachedNodeIds).toEqual(['b', 'c', 'd']);
  expect(analyzeNeighborhood([], [], { nodeId: 'missing' })).toBeUndefined();
});

it('define resultados para grafos vacíos y no muta la entrada', () => {
  expect(computeStructuralMetrics([], [])).toEqual({
    nodeCount: 0,
    edgeCount: 0,
    density: 0,
    clustering: {},
    averageClustering: 0,
    weaklyConnectedComponents: [],
    stronglyConnectedComponents: [],
  });
  expect(findWeightedPaths([], [], { source: 'a', target: 'b' })).toEqual([]);
  expect(predictLinks([], [])).toEqual([]);

  const nodes = STRUCTURE_GRAPH.nodes.map((node) => ({ ...node }));
  const edges = STRUCTURE_GRAPH.edges.map((edge) => ({ ...edge }));
  const beforeNodes = structuredClone(nodes);
  const beforeEdges = structuredClone(edges);
  computeStructuralMetrics(nodes, edges, { directed: false });
  findWeightedPaths(nodes, edges, {
    source: 'a',
    target: 'd',
    directed: false,
  });
  expect(nodes).toEqual(beforeNodes);
  expect(edges).toEqual(beforeEdges);
});

it('nunca sugiere una relación ya existente', () => {
  fc.assert(
    fc.property(
      fc.uniqueArray(fc.constantFrom('n0', 'n1', 'n2', 'n3', 'n4'), {
        minLength: 3,
        maxLength: 5,
      }),
      fc.array(
        fc.record({
          source: fc.constantFrom('n0', 'n1', 'n2', 'n3', 'n4'),
          target: fc.constantFrom('n0', 'n1', 'n2', 'n3', 'n4'),
        }),
        { minLength: 1, maxLength: 8 },
      ),
      (nodeIds, rawEdges) => {
        const nodes = nodeIds.map((id) => ({ id }));
        const edges = rawEdges
          .filter(
            (edge) =>
              edge.source !== edge.target &&
              nodeIds.includes(edge.source) &&
              nodeIds.includes(edge.target),
          )
          .map((edge) => ({ ...edge, weight: 1 }));
        const suggestions = predictLinks(nodes, edges, { directed: false });
        const existing = new Set(
          edges.map((edge) =>
            edge.source < edge.target
              ? `${edge.source}|${edge.target}`
              : `${edge.target}|${edge.source}`,
          ),
        );
        for (const suggestion of suggestions) {
          expect(
            existing.has(`${suggestion.source}|${suggestion.target}`),
          ).toBe(false);
        }
      },
    ),
    { numRuns: 25 },
  );
});

it('calcula componentes fuertes en cadenas largas sin desbordar la pila', () => {
  const nodes = Array.from({ length: 20_000 }, (_, index) => ({
    id: String(index),
  }));
  const edges = nodes.slice(1).map((node, index) => ({
    source: String(index),
    target: node.id,
  }));
  const metrics = computeStructuralMetrics(nodes, edges, { directed: true });
  expect(metrics.stronglyConnectedComponents).toHaveLength(nodes.length);
});
