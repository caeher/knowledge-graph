import { expect, it } from 'vitest';

import { createAnalyticsProvider } from '../src/index.js';
import {
  DISCONNECTED_GRAPH,
  REFERENCE_GRAPH,
  referenceNetworkxMetric,
} from './networkx-reference.js';

const provider = createAnalyticsProvider();

async function runMetric(
  algorithm:
    | 'degree'
    | 'pagerank'
    | 'betweenness'
    | 'betweenness-sampling'
    | 'closeness'
    | 'eigenvector',
  nodes = REFERENCE_GRAPH.nodes,
  edges = REFERENCE_GRAPH.edges,
  options?: Record<string, unknown>,
) {
  return provider.run(
    {
      nodes,
      edges,
      metrics: [{ algorithm, options }],
    },
    {
      workspace: { root: 'test' },
      logger: { debug() {}, info() {}, warn() {}, error() {} },
      signal: new AbortController().signal,
      executionId: 'test',
    },
  );
}

function valuesByNode(
  result: Awaited<ReturnType<typeof runMetric>>,
  algorithm: string,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const annotation of result.nodeAnnotations) {
    if (annotation.metric === algorithm) {
      out[annotation.nodeId] = annotation.value;
    }
  }
  return out;
}

async function expectMatchesNetworkx(
  algorithm:
    | 'degree'
    | 'pagerank'
    | 'betweenness'
    | 'betweenness-sampling'
    | 'closeness'
    | 'eigenvector',
  tolerance = 1e-4,
  options: Record<string, unknown> = { directed: true, useWeight: true },
) {
  const reference = await referenceNetworkxMetric(
    REFERENCE_GRAPH.nodes,
    REFERENCE_GRAPH.edges,
    algorithm,
    options,
  );
  const result = await runMetric(
    algorithm,
    REFERENCE_GRAPH.nodes,
    REFERENCE_GRAPH.edges,
    options,
  );
  const actual = valuesByNode(result, algorithm);
  for (const [nodeId, expected] of Object.entries(reference.values)) {
    if (tolerance >= 0.01) {
      expect(Math.abs((actual[nodeId] ?? 0) - expected)).toBeLessThanOrEqual(
        tolerance,
      );
      continue;
    }
    const digits = Math.max(0, Math.round(-Math.log10(tolerance)));
    expect(actual[nodeId]).toBeCloseTo(expected, digits);
  }
}

it('coincide con NetworkX dentro de tolerancia', async () => {
  await expectMatchesNetworkx('degree');
  await expectMatchesNetworkx('pagerank');
  await expectMatchesNetworkx('eigenvector');
  for (const directed of [true, false]) {
    for (const useWeight of [true, false]) {
      const options = { directed, useWeight };
      await expectMatchesNetworkx('closeness', 1e-6, options);
      await expectMatchesNetworkx('betweenness', 1e-6, options);
      await expectMatchesNetworkx('betweenness-sampling', 1e-6, {
        ...options,
        sampleSize: REFERENCE_GRAPH.nodes.length,
      });
    }
  }
}, 60_000);

it('define resultados para grafos vacíos, desconectados y nodos sin salida', async () => {
  const empty = await runMetric('degree', [], []);
  expect(empty.nodeAnnotations).toEqual([]);

  const disconnected = await runMetric(
    'closeness',
    DISCONNECTED_GRAPH.nodes,
    DISCONNECTED_GRAPH.edges,
    { directed: false, useWeight: true },
  );
  expect(valuesByNode(disconnected, 'closeness')).toMatchObject({
    solo: 0,
    'pair-a': expect.any(Number),
    'pair-b': expect.any(Number),
  });

  const sink = await runMetric(
    'pagerank',
    [{ id: 'only' }, { id: 'sink' }],
    [{ source: 'only', target: 'sink', weight: 1 }],
  );
  expect(valuesByNode(sink, 'pagerank').sink).toBeGreaterThan(0);
});

it('informa falta de convergencia en algoritmos iterativos', async () => {
  const result = await runMetric(
    'pagerank',
    REFERENCE_GRAPH.nodes,
    REFERENCE_GRAPH.edges,
    {
      maxIterations: 1,
      tolerance: 1e-12,
    },
  );
  const convergedFlags = result.nodeAnnotations
    .filter((item) => item.metric === 'pagerank')
    .map((item) => item.converged);
  expect(convergedFlags).toContain(false);
});

it('no modifica nodos ni relaciones de entrada', async () => {
  const nodes = REFERENCE_GRAPH.nodes.map((node) => ({ ...node }));
  const edges = REFERENCE_GRAPH.edges.map((edge) => ({ ...edge }));
  const beforeNodes = structuredClone(nodes);
  const beforeEdges = structuredClone(edges);

  await provider.run(
    {
      nodes,
      edges,
      metrics: [{ algorithm: 'degree' }, { algorithm: 'pagerank' }],
    },
    {
      workspace: { root: 'test' },
      logger: { debug() {}, info() {}, warn() {}, error() {} },
      signal: new AbortController().signal,
      executionId: 'test',
    },
  );

  expect(nodes).toEqual(beforeNodes);
  expect(edges).toEqual(beforeEdges);
});

it('la intermediación por muestreo conserva la escala de la exacta', async () => {
  const nodes = Array.from({ length: 40 }, (_, index) => ({
    id: `n${String(index)}`,
  }));
  const edges = nodes.slice(1).map((node) => ({
    source: 'n0',
    target: node.id,
  }));
  const options = { directed: false, seed: 3, sampleSize: 20 };
  const exact = valuesByNode(
    await runMetric('betweenness', nodes, edges, options),
    'betweenness',
  );
  const sampled = valuesByNode(
    await runMetric('betweenness-sampling', nodes, edges, options),
    'betweenness-sampling',
  );
  expect(exact['n0']).toBeCloseTo(1, 8);
  expect(Math.abs(sampled['n0']! - 1)).toBeLessThan(0.1);
});

it('el vector propio converge en un grafo bipartito', async () => {
  const result = await runMetric(
    'eigenvector',
    [{ id: 'hub' }, { id: 'x' }, { id: 'y' }],
    [
      { source: 'hub', target: 'x' },
      { source: 'hub', target: 'y' },
    ],
    { directed: false },
  );
  expect(result.nodeAnnotations.every((item) => item.converged)).toBe(true);
  expect(valuesByNode(result, 'eigenvector')['hub']).toBeCloseTo(
    Math.SQRT1_2,
    4,
  );
});
