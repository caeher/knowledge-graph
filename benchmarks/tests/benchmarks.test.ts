import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { createGraph, createVectors, exactNeighbors } from '../src/dataset.js';
import { renderReport } from '../src/render-report.js';
import {
  findRegressions,
  summarize,
  type BenchmarkReport,
  type CaseResult,
} from '../src/results.js';
import { runIsolated } from '../src/run-isolated.js';

describe('datos sintéticos', () => {
  it('se repiten con la misma semilla', () => {
    expect(createGraph(200)).toEqual(createGraph(200));
    expect(createGraph(200, 1)).not.toEqual(createGraph(200, 2));
    expect(createVectors(50, 2)).toEqual(createVectors(50, 2));
  });

  it('el grafo tiene nodos muy conectados y extremos válidos', () => {
    const { nodes, edges } = createGraph(2_000);
    const degree = new Map(nodes.map(({ id }) => [id, 0]));
    for (const { source, target } of edges) {
      degree.set(source, (degree.get(source) ?? Number.NaN) + 1);
      degree.set(target, (degree.get(target) ?? Number.NaN) + 1);
    }
    const degrees = [...degree.values()];
    expect(degree.size).toBe(2_000);
    const mean = (2 * edges.length) / nodes.length;
    expect(mean).toBeGreaterThan(5);
    expect(Math.max(...degrees)).toBeGreaterThan(4 * mean);
    expect(new Set(edges.map(({ id }) => id)).size).toBe(edges.length);
  });

  it('los vecinos exactos coinciden con ordenar todas las similitudes', () => {
    const { vectors, queries } = createVectors(300, 5);
    for (const query of queries) {
      const sorted = vectors
        .map((vector, index) => ({
          index,
          score: vector.reduce(
            (sum, value, axis) => sum + value * query[axis]!,
            0,
          ),
        }))
        .sort((left, right) => right.score - left.score)
        .slice(0, 10)
        .map(({ index }) => index);
      expect(exactNeighbors(vectors, query, 10)).toEqual(sorted);
    }
  });
});

const environment = {
  date: '2026-01-01T00:00:00.000Z',
  cpu: 'cpu',
  cores: 1,
  memoryGb: 1,
  os: 'os',
  node: 'v22',
  calibrationMs: 10,
};

const search = (totalMs: number, recall: number): CaseResult => ({
  group: 'vectors',
  engine: 'memory',
  size: 1_000,
  status: 'completed',
  measurements: [
    {
      kind: 'vector-search',
      ...summarize('búsqueda', [totalMs]),
      recall,
      limit: 10,
    },
  ],
});

const report = (
  results: readonly CaseResult[],
  calibrationMs = 10,
): BenchmarkReport => ({
  environment: { ...environment, calibrationMs },
  configuration: {},
  versions: {},
  results,
});

describe('resultados', () => {
  it('calcula percentiles por rango', () => {
    const durations = Array.from({ length: 100 }, (_, index) => 100 - index);
    expect(summarize('x', durations)).toMatchObject({
      p50: 50,
      p95: 95,
      p99: 99,
      max: 100,
      totalMs: 5_050,
    });
  });

  it('detecta regresiones según la velocidad de la máquina', () => {
    const baseline = report([search(100, 1)]);
    expect(findRegressions(baseline, report([search(290, 1)]))).toEqual([]);
    expect(findRegressions(baseline, report([search(310, 1)]))).toHaveLength(1);
    // Una máquina el doble de lenta tiene el doble de margen.
    expect(findRegressions(baseline, report([search(310, 1)], 20))).toEqual([]);
    expect(findRegressions(baseline, report([search(100, 0.9)]))).toEqual([
      expect.stringContaining('acierto'),
    ]);
    expect(findRegressions(baseline, report([]))).toHaveLength(1);
    const timeout = { ...search(1, 1), status: 'timeout' as const };
    expect(findRegressions(baseline, report([timeout]))).toEqual([
      expect.stringContaining('timeout'),
    ]);
  });

  it('publica el acierto y lo que no terminó', () => {
    const markdown = renderReport(
      report([
        search(1, 0.987),
        {
          group: 'vectors',
          engine: 'otro',
          size: 100_000,
          status: 'out-of-memory',
          error: 'Agotó 1 MB de memoria.',
          measurements: [],
        },
      ]),
    );
    expect(markdown).toContain('98,7 %');
    expect(markdown).toMatch(/otro con 100.000: agotó la memoria/);
  });
});

describe('aislamiento', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'kg-bench-test-'));
  afterAll(() => {
    rmSync(directory, { recursive: true, force: true });
  });
  const run = (body: string, limits = { timeoutMs: 30_000, heapMb: 64 }) => {
    const childPath = path.join(
      directory,
      `child-${String(Math.random())}.mjs`,
    );
    writeFileSync(childPath, `process.once('message', () => { ${body} });`);
    return runIsolated(
      { group: 'graph', engine: 'x', size: 1, directory },
      { ...limits, childPath },
    );
  };

  it('distingue falta de memoria, de tiempo y fallo', async () => {
    expect(
      await run(
        'const all = []; for (;;) all.push(Array.from({ length: 1000 }, () => ({})));',
      ),
    ).toMatchObject({ status: 'out-of-memory' });
    expect(
      await run(
        `process.send({ type: 'measurement', measurement: { name: 'a' } }); setInterval(() => {}, 1000);`,
        { timeoutMs: 3_000, heapMb: 64 },
      ),
    ).toMatchObject({ status: 'timeout', measurements: [{ name: 'a' }] });
    expect(await run('process.exit(3);')).toMatchObject({
      status: 'failed',
      error: expect.stringContaining('3'),
    });
  });
});
