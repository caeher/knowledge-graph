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
  const result = await runMetric(algorithm, REFERENCE_GRAPH.nodes, REFERENCE_GRAPH.edges, options);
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

it(
  'coincide con NetworkX dentro de tolerancia',
  async () => {
    await expectMatchesNetworkx('degree');
    await expectMatchesNetworkx('pagerank');
    await expectMatchesNetworkx('closeness');
    await expectMatchesNetworkx('betweenness', 1e-3, {
      directed: true,
      useWeight: false,
    });
    await expectMatchesNetworkx('eigenvector', 0.25);
    await expectMatchesNetworkx('betweenness-sampling', 0.35, {
      directed: true,
      useWeight: false,
      sampleSize: 3,
      seed: 1,
    });
  },
  60_000,
);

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
  const result = await runMetric('pagerank', REFERENCE_GRAPH.nodes, REFERENCE_GRAPH.edges, {
    maxIterations: 1,
    tolerance: 1e-12,
  });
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