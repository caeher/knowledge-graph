import {
  createInMemoryCache,
  createInMemoryGraphStorage,
  createInMemoryVectorStorage,
} from '@caeher/knowledge-graph-memory-engine';
import {
  KnowledgeGraphProviderError,
  BUILTIN_PROVIDER_KINDS,
  type GraphStorageProvider,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { graphArbitrary } from '../src/arbitraries.js';
import {
  checkProvider,
  ContractViolationError,
  createMockEmbeddingProvider,
  createMockLlmProvider,
  createSampleGraph,
  createTestProcessingContext,
  listContractRules,
  testProvider as registerProviderTests,
  withFaults,
  type ProviderReport,
} from '../src/index.js';
import { testProvider } from '../src/vitest.js';

testProvider('cache', () => createInMemoryCache());
testProvider('graph-storage', () => createInMemoryGraphStorage());
testProvider('vector-storage', () => createInMemoryVectorStorage());
testProvider('embedding', () => createMockEmbeddingProvider());
testProvider('llm', () =>
  createMockLlmProvider({
    structured: () => ({ answer: 42, city: 'Madrid' }),
  }),
);

const failed = ({ results }: ProviderReport): string[] =>
  results.filter(({ status }) => status === 'failed').map(({ id }) => id);

describe('implementaciones defectuosas', () => {
  const brokenGraph = (
    change: (base: GraphStorageProvider) => Partial<GraphStorageProvider>,
  ) =>
    checkProvider('graph-storage', () => {
      const base = createInMemoryGraphStorage();
      return { ...base, ...change(base) };
    });
  const brokenVectors = (
    change: (base: VectorStorageProvider) => Partial<VectorStorageProvider>,
  ) =>
    checkProvider('vector-storage', () => {
      const base = createInMemoryVectorStorage();
      return { ...base, ...change(base) };
    });
  const shared = createTestProcessingContext('todos');

  it.each<[string, () => Promise<ProviderReport>]>([
    ['identity', () => brokenGraph(() => ({ name: '' }))],
    [
      'capabilities',
      () => brokenGraph(() => ({ capabilities: ['teleport' as never] })),
    ],
    [
      'lifecycle',
      () => {
        return brokenGraph(() => {
          let disposed = false;
          return {
            dispose: () => {
              if (disposed) {
                throw new Error('already disposed');
              }
              disposed = true;
            },
          };
        });
      },
    ],
    [
      'cancellation',
      () =>
        brokenGraph((base) => ({
          upsertNodes: (nodes, ctx) =>
            base.upsertNodes(nodes, { ...ctx, signal: shared.signal }),
          getNodes: (ids, ctx) =>
            base.getNodes(ids, { ...ctx, signal: shared.signal }),
        })),
    ],
    [
      'workspace-isolation',
      () =>
        brokenGraph((base) => ({
          upsertNodes: (nodes) => base.upsertNodes(nodes, shared),
          getNodes: (ids) => base.getNodes(ids, shared),
        })),
    ],
    [
      'transaction-rollback',
      () =>
        brokenGraph((base) => ({
          beginTransaction: async (options, ctx) => ({
            ...(await base.beginTransaction(options, ctx)),
            rollback: async () => undefined,
          }),
        })),
    ],
    [
      'missing-ids',
      () =>
        brokenGraph((base) => ({
          getNodes: async (ids, ctx) =>
            (await base.getNodes(ids, ctx)).filter(
              (node) => node !== undefined,
            ),
        })),
    ],
    [
      'score-order',
      () =>
        brokenVectors((base) => ({
          query: async (name, query, ctx) =>
            [...(await base.query(name, query, ctx))].reverse(),
        })),
    ],
    [
      'filters',
      () =>
        brokenVectors((base) => ({
          query: (name, query, ctx) =>
            base.query(name, { ...query, filter: undefined }, ctx),
        })),
    ],
    [
      'batch',
      () =>
        brokenVectors((base) => ({
          upsert: (name, records, ctx) =>
            base.upsert(name, records.slice(0, 100), ctx),
        })),
    ],
    [
      'ttl',
      () =>
        checkProvider('cache', () => {
          const base = createInMemoryCache();
          return {
            ...base,
            set: (key, value, options, ctx) =>
              base.set(key, value, { ...options, ttlMs: undefined }, ctx),
          };
        }),
    ],
    [
      'dimensions',
      () =>
        checkProvider('embedding', () => {
          const base = createMockEmbeddingProvider();
          return {
            ...base,
            embed: async (input, ctx, options) => {
              const result = await base.embed(input, ctx, options);
              return {
                ...result,
                vectors: result.vectors.map((vector) => vector.slice(1)),
              };
            },
          };
        }),
    ],
  ])('detecta la regla %s', async (rule, check) => {
    const report = await check();
    expect(report.ok).toBe(false);
    expect(failed(report)).toContain(rule);
    const { error } = report.results.find(({ id }) => id === rule)!;
    expect(error).toBeInstanceOf(ContractViolationError);
    expect(error).toMatchObject({ kind: report.kind, rule });
    expect(error!.message).toMatch(`[${String(report.kind)}/${rule}]`);
  });
});

it('tiene reglas propias y sin ids repetidos en todas las categorías', () => {
  const common = listContractRules('cache').filter(({ id }) =>
    ['identity', 'capabilities', 'lifecycle', 'cancellation'].includes(id),
  );
  expect(common).toHaveLength(4);
  for (const kind of BUILTIN_PROVIDER_KINDS) {
    const ids = listContractRules(kind).map(({ id }) => id);
    expect(new Set(ids).size, kind).toBe(ids.length);
    expect(ids.length, kind).toBeGreaterThan(6);
  }
});

it('informa de lo que no se comprueba y por qué', async () => {
  const report = await checkProvider(
    'llm',
    () => ({ ...createMockLlmProvider(), capabilities: [] }),
    { skip: { generate: 'Cuota agotada' } },
  );
  expect(report.ok).toBe(true);
  expect(report.results).toContainEqual(
    expect.objectContaining({
      id: 'generate',
      status: 'skipped',
      reason: 'Cuota agotada',
    }),
  );
  expect(report.results).toContainEqual(
    expect.objectContaining({
      id: 'streaming',
      status: 'skipped',
      reason: 'The provider does not declare "streaming".',
    }),
  );
});

it('funciona con cualquier ejecutor y explica si no hay ninguno', async () => {
  const tests: (() => Promise<void>)[] = [];
  registerProviderTests('llm', () => createMockLlmProvider(), {
    skip: { 'structured-schema': 'sin datos', 'structured-instructions': '-' },
    runner: {
      describe: (_name, define) => {
        define();
      },
      it: (_name, run) => tests.push(run),
    },
  });
  expect(tests).toHaveLength(listContractRules('llm').length);
  for (const run of tests) {
    await run();
  }
  expect(() => {
    registerProviderTests('llm', () => createMockLlmProvider());
  }).toThrow(/no global describe/);
});

describe('datos y dobles', () => {
  it('la semilla decide el grafo', () => {
    const graph = createSampleGraph({ nodes: 30, seed: 4 });
    expect(graph.metadata.createdAt).toBe('2000-01-01T00:00:00.000Z');
    expect(
      graph.nodes.every(
        ({ createdAt }) => createdAt === graph.metadata.createdAt,
      ),
    ).toBe(true);
    expect(
      graph.edges.every(
        ({ createdAt }) => createdAt === graph.metadata.createdAt,
      ),
    ).toBe(true);
    expect(graph).toEqual(createSampleGraph({ nodes: 30, seed: 4 }));
    expect(graph).not.toEqual(createSampleGraph({ nodes: 30, seed: 5 }));
  });

  it('los grafos generados se guardan y recuperan iguales', async () => {
    await fc.assert(
      fc.asyncProperty(graphArbitrary(), async ({ nodes, edges }) => {
        const storage = createInMemoryGraphStorage();
        const ctx = createTestProcessingContext('generado');
        await storage.upsertNodes(nodes, ctx);
        await storage.upsertEdges(edges, ctx);
        const stored = await storage.getEdges(
          edges.map(({ id }) => id),
          ctx,
        );
        expect(stored).toEqual(edges);
      }),
      { numRuns: 30 },
    );
  });

  it('withFaults falla cuando se le pide y respeta la cancelación', async () => {
    const ctx = createTestProcessingContext('fallos');
    const request = { messages: [{ role: 'user' as const, content: 'hola' }] };
    const flaky = withFaults(createMockLlmProvider(), {
      fail: (_method, call) =>
        call === 1 ? new KnowledgeGraphProviderError('caído') : undefined,
    });
    await expect(flaky.generate(request, ctx)).rejects.toThrow('caído');
    expect((await flaky.generate(request, ctx)).text).toBe('ok');

    const slow = withFaults(createMockLlmProvider(), { latencyMs: 60_000 });
    await expect(
      slow.generate(request, { ...ctx, signal: AbortSignal.timeout(5) }),
    ).rejects.toMatchObject({ name: 'KnowledgeGraphCancelledError' });
  });
});
