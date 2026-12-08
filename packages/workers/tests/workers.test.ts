import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';

import {
  KnowledgeGraphCancelledError,
  KnowledgeGraphConfigurationError,
  KnowledgeGraphProviderError,
  KnowledgeGraphValidationError,
  startLayoutSimulation,
  type AnalyticsProvider,
  type AnalyticsRunInput,
  type LayoutProgress,
} from '@caeher/knowledge-graph-contracts';
import { createD3ForceLayout } from '@caeher/knowledge-graph-layout-d3-force';
import { createForceAtlas2Layout } from '@caeher/knowledge-graph-layout-force-atlas2';
import { createAnalyticsProvider } from '@caeher/knowledge-graph-provider-analytics';
import { createCommunityProvider } from '@caeher/knowledge-graph-provider-communities';
import {
  createClusteredLayoutInput,
  createTestProcessingContext,
} from '@caeher/knowledge-graph-testing';
import { testProvider } from '@caeher/knowledge-graph-testing/vitest';
import { afterAll, describe, expect, it, vi } from 'vitest';

import {
  createWorkerPool,
  runInWorker,
  type WorkerPool,
} from '../src/index.js';
import {
  buffersOf,
  packGraph,
  packPositions,
  unpackGraph,
  unpackPositions,
} from '../src/pack-graph.js';

const fixtures = new URL('./fixtures/', import.meta.url);
const createWorker = (): Worker => new Worker(new URL('worker.js', fixtures));
const pools: WorkerPool[] = [];

function pool(options: Partial<Parameters<typeof createWorkerPool>[0]> = {}) {
  const created = createWorkerPool({ createWorker, size: 2, ...options });
  pools.push(created);
  return created;
}

afterAll(async () => {
  await Promise.all(pools.map((item) => item.dispose()));
});

const graph = createClusteredLayoutInput(4, 10);
const input: AnalyticsRunInput = {
  ...graph,
  metrics: [{ algorithm: 'pagerank' }, { algorithm: 'betweenness' }],
};
const ctx = createTestProcessingContext('normal');
const scripted: AnalyticsProvider = {
  ...createAnalyticsProvider(),
  name: 'scripted',
};

describe('contratos dentro del worker', () => {
  const shared = pool();
  testProvider('analytics', () =>
    runInWorker(createAnalyticsProvider(), { pool: shared }),
  );
  testProvider('community', () =>
    runInWorker(createCommunityProvider(), { pool: shared }),
  );
  testProvider(
    'layout',
    () => runInWorker(createD3ForceLayout(), { pool: shared }),
    {
      input: (base) => ({ ...base, options: { spacing: 60, iterations: 80 } }),
      maxDrift: 6,
    },
  );
});

describe('mismo resultado que en el hilo principal', () => {
  const shared = pool();

  it('análisis', async () => {
    const local = createAnalyticsProvider();
    expect(
      await runInWorker(local, { pool: shared }).run(input, ctx),
    ).toStrictEqual(await local.run(input, ctx));
  });

  it('comunidades', async () => {
    const local = createCommunityProvider();
    const remote = runInWorker(local, { pool: shared });
    for (const algorithm of ['louvain', 'leiden'] as const) {
      const request = { ...graph, options: { algorithm, seed: 3 } };
      expect(await remote.detect(request, ctx)).toStrictEqual(
        await local.detect(request, ctx),
      );
    }
  });

  it('layout, también paso a paso y desde un estado antiguo', async () => {
    const local = createForceAtlas2Layout();
    const remote = runInWorker(local, { pool: shared });
    const request = { ...graph, options: { iterations: 30 } };
    const expected = await local.compute(request, ctx);
    expect(await remote.compute(request, ctx)).toStrictEqual(expected);

    const frames: LayoutProgress[] = [];
    const simulation = startLayoutSimulation(remote, request, ctx, {
      onProgress: (progress) => frames.push(progress),
    });
    expect(await simulation.finished).toStrictEqual(expected);
    expect(frames.length).toBeGreaterThan(3);
    expect(frames[0]!.layout.positions).not.toEqual(expected.positions);

    // El worker solo guarda el último estado; los demás se envían completos.
    const second = await remote.step(request, ctx, frames[0] as never);
    expect(second.layout).toStrictEqual(frames[1]!.layout);
  });
});

describe('grupo de workers', () => {
  it('reparte el trabajo sin pasar del límite', async () => {
    const limited = pool({ size: 2, maxQueueSize: 2 });
    const remote = runInWorker(scripted, { pool: limited });
    const runs = Array.from({ length: 4 }, () => remote.run(input, ctx));
    await vi.waitFor(() => {
      expect(limited.stats).toMatchObject({
        workers: 2,
        running: 2,
        queued: 2,
      });
    });
    await expect(remote.run(input, ctx)).rejects.toThrow(/2 queued tasks/);
    await Promise.all(runs);
    expect(limited.stats).toMatchObject({ workers: 2, running: 0, queued: 0 });
  });

  it('cancelar interrumpe un cálculo bloqueado y el grupo sigue sirviendo', async () => {
    const single = pool({ size: 1 });
    const remote = runInWorker(scripted, { pool: single });
    await remote.run(input, ctx);
    const running = new AbortController();
    const queued = new AbortController();
    const blocked = remote.run(input, {
      ...createTestProcessingContext('forever'),
      signal: running.signal,
    });
    const waiting = remote.run(input, { ...ctx, signal: queued.signal });
    const last = remote.run(input, ctx);
    await vi.waitFor(() => {
      expect(single.stats).toMatchObject({ running: 1, queued: 2 });
    });
    queued.abort();
    await expect(waiting).rejects.toBeInstanceOf(KnowledgeGraphCancelledError);
    running.abort();
    await expect(blocked).rejects.toBeInstanceOf(KnowledgeGraphCancelledError);
    expect((await last).nodeAnnotations.length).toBeGreaterThan(0);
  });

  it('se recupera de un worker que se cae', async () => {
    const started = vi.fn(createWorker);
    const remote = runInWorker(scripted, {
      pool: pool({ size: 1, createWorker: started }),
    });
    await remote.run(input, ctx);
    await expect(
      remote.run(input, createTestProcessingContext('crash')),
    ).rejects.toThrow(KnowledgeGraphProviderError);
    await remote.run(input, ctx);
    expect(started).toHaveBeenCalledTimes(3);
  });

  it('conserva la clase de los errores y los mensajes del registro', async () => {
    const remote = runInWorker(scripted, { pool: pool() });
    await expect(
      remote.run(input, createTestProcessingContext('invalid')),
    ).rejects.toMatchObject({
      constructor: KnowledgeGraphValidationError,
      issues: [{ path: 'nodes', reason: 'Too strange.' }],
    });
    const info = vi.fn();
    await remote.run(input, { ...ctx, logger: { ...ctx.logger, info } });
    expect(info).toHaveBeenCalledWith('Working', { nodes: 40 });
  });

  it('explica lo que no se puede enviar o no existe en el worker', async () => {
    const shared = pool();
    await expect(
      runInWorker(scripted, { pool: shared }).run(
        { ...input, metrics: [(() => 0) as never] },
        ctx,
      ),
    ).rejects.toThrow(/must not contain functions/);
    await expect(
      runInWorker({ ...scripted, name: 'other' }, { pool: shared }).run(
        input,
        ctx,
      ),
    ).rejects.toThrow(/does not serve "analytics\/other"/);
    await expect(
      runInWorker({ ...scripted, version: '0.1.0' }, { pool: shared }).run(
        input,
        ctx,
      ),
    ).rejects.toThrow(KnowledgeGraphConfigurationError);
  });

  it('al liberarlo cancela lo pendiente', async () => {
    const own = pool({ size: 1 });
    const remote = runInWorker(scripted, { pool: own });
    const run = remote.run(input, ctx);
    const rejected = expect(run).rejects.toBeInstanceOf(
      KnowledgeGraphCancelledError,
    );
    await own.dispose();
    await rejected;
    await expect(remote.run(input, ctx)).rejects.toThrow(/already disposed/);
  });
});

describe('sin workers', () => {
  it.each<[string, () => Worker]>([
    [
      'no se pueden crear',
      () => {
        throw new Error('Worker is not defined');
      },
    ],
    ['no cargan', () => new Worker(new URL('missing.js', fixtures))],
    [
      'no responden',
      () => new Worker('setInterval(() => 0, 1e3)', { eval: true }),
    ],
  ])('calcula en el hilo principal y avisa si %s', async (_case, create) => {
    const own = pool({ createWorker: create, startupTimeoutMs: 300 });
    const local = createAnalyticsProvider();
    const remote = runInWorker(local, { pool: own });
    const warn = vi.fn();
    const warned = { ...ctx, logger: { ...ctx.logger, warn } };
    const results = await Promise.all([
      remote.run(input, warned),
      remote.run(input, warned),
    ]);
    const expected = await local.run(input, ctx);
    expect(results).toStrictEqual([expected, expected]);
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]![0]).toMatch(/main thread/);
    expect(own.stats.available).toBe(false);
  });
});

describe('arrays tipados', () => {
  it('conservan cualquier texto, los campos ausentes y los valores extremos', () => {
    const original = {
      nodes: [
        { id: '' },
        { id: 'ñ🤖\uD800', size: Number.NaN, community: '' },
        { id: 'x'.repeat(20_000), size: 0 },
      ],
      edges: [
        { source: '', target: 'ausente' },
        {
          id: 'e',
          source: 'ñ🤖\uD800',
          target: '',
          type: 'T',
          directed: false,
          weight: -0,
        },
      ],
    };
    const packed = packGraph(original);
    const buffers = buffersOf(packed);
    expect(new Set(buffers).size).toBe(12);
    const moved = structuredClone(packed, { transfer: buffers });
    expect(buffers.every(({ byteLength }) => byteLength === 0)).toBe(true);
    expect(unpackGraph(moved)).toStrictEqual(original);

    const positions = { b: { x: 1, y: 2 }, a: { x: 1, y: 2, z: 0 } };
    const restored = unpackPositions(packPositions(positions));
    expect(restored).toStrictEqual(positions);
    expect(Object.keys(restored)).toEqual(['b', 'a']);
  });
});

describe('empaquetadores', () => {
  const entry = fileURLToPath(new URL('page.js', fixtures));

  /** El worker va en su propio archivo y ninguno necesita módulos de Node.js. */
  async function expectBrowserBundle(directory: string): Promise<void> {
    const names = (await readdir(directory, { recursive: true })).filter(
      (name) => name.endsWith('.js'),
    );
    const sources = await Promise.all(
      names.map((name) => readFile(join(directory, name), 'utf8')),
    );
    expect(
      sources.filter((code) => code.includes('does not serve')),
    ).toHaveLength(1);
    expect(sources.length).toBeGreaterThan(1);
    for (const code of sources) {
      expect(code).not.toMatch(/(?:from|require\()\s*["']node:/);
    }
  }

  it('Vite', async () => {
    const { build } = await import('vite');
    const outDir = await mkdtemp(join(tmpdir(), 'kg-vite-'));
    try {
      await build({
        root: fileURLToPath(fixtures),
        logLevel: 'error',
        configFile: false,
        worker: { format: 'es' },
        build: {
          outDir,
          emptyOutDir: true,
          minify: false,
          rollupOptions: { input: entry, preserveEntrySignatures: 'strict' },
        },
      });
      await expectBrowserBundle(outDir);
    } finally {
      await rm(outDir, { recursive: true, force: true });
    }
  }, 60_000);

  it('webpack', async () => {
    const { default: webpack } = await import('webpack');
    const outDir = await mkdtemp(join(tmpdir(), 'kg-webpack-'));
    try {
      await new Promise<void>((resolve, reject) => {
        webpack(
          {
            mode: 'development',
            devtool: false,
            target: 'web',
            entry,
            output: { path: outDir },
          },
          (error, stats) => {
            if (error !== null || stats?.hasErrors() === true) {
              reject(error ?? new Error(stats!.toString('errors-only')));
            } else {
              resolve();
            }
          },
        );
      });
      await expectBrowserBundle(outDir);
    } finally {
      await rm(outDir, { recursive: true, force: true });
    }
  }, 60_000);
});
