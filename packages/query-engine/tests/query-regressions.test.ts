import * as fc from 'fast-check';
import type { GraphStorageTraversalStep } from '@caeher/knowledge-graph-contracts';
import { createInMemoryGraphStorage } from '@caeher/knowledge-graph-storage-memory';
import { createTestProcessingContext } from '@caeher/knowledge-graph-testing';
import type { EdgeInput, NodeInput } from '@caeher/knowledge-graph-graph-model';
import { describe, expect, it, vi } from 'vitest';

import {
  createGraphQueryEngine,
  createStorageGraphQuerySource,
  traverseGeneric,
  type GraphFluentWherePredicate,
} from '../src/index.js';

async function setup(
  nodes: readonly Partial<NodeInput>[],
  edges: readonly Partial<EdgeInput>[] = [],
) {
  const storage = createInMemoryGraphStorage();
  const ctx = createTestProcessingContext('ws');
  await storage.upsertNodes(
    nodes.map((node) => ({ type: 't', label: node.id!, id: '', ...node })),
    ctx,
  );
  await storage.upsertEdges(
    edges.map((edge) => ({
      id: `${edge.source!}-${edge.target!}`,
      source: '',
      target: '',
      type: 'X',
      ...edge,
    })),
    ctx,
  );
  const source = createStorageGraphQuerySource({ storage, ctx });
  return { storage, source, engine: createGraphQueryEngine(source) };
}

async function collect(steps: AsyncIterable<GraphStorageTraversalStep>) {
  const ids: string[] = [];
  for await (const step of steps) {
    ids.push(
      step.kind === 'node'
        ? `n:${step.node.id}:${String(step.depth)}`
        : `e:${step.edge.id}:${String(step.depth)}`,
    );
  }
  return ids;
}

describe('where', () => {
  const nodes = [
    { id: 'a', label: 'A', properties: { n: 1 } },
    { id: 'b', label: 'B', properties: { n: 2 } },
    { id: 'c', label: 'C', properties: {} },
  ];
  const cases: [GraphFluentWherePredicate, string[]][] = [
    [{ not: { n: 1 } }, ['b', 'c']],
    [{ not: { label: 'A' } }, ['b', 'c']],
    [{ not: { label: 'A', n: 1 } }, ['b', 'c']],
    [{ not: { label: 'A', n: 2 } }, ['a', 'b', 'c']],
    [{ or: [{ label: 'A' }, { n: 2 }] }, ['a', 'b']],
    [
      { or: [{ n: 1 }, { and: [{ label: 'C' }, { not: { n: 1 } }] }] },
      ['a', 'c'],
    ],
    [{ label: ['A', 'C'], n: { gte: 1 } }, ['a']],
    [{ or: [] }, []],
  ];
  it.each(cases)('%j', async (predicate, expected) => {
    const { engine } = await setup(nodes);
    const query = engine.query().where(predicate);
    const result = await query.execute();
    expect(result.nodes.map((node) => node.id)).toEqual(expected);
    expect(await query.count()).toBe(expected.length);
  });
});

describe('paginación', () => {
  it('no repite ni omite con cualquier orden, tipos mixtos e ids sin normalizar', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(fc.string({ minLength: 1, maxLength: 3 }), {
          minLength: 1,
          maxLength: 12,
        }),
        fc.array(
          fc.option(
            fc.oneof(fc.integer({ min: 0, max: 2 }), fc.constantFrom('a', 'B')),
            {
              nil: undefined,
            },
          ),
          { minLength: 12, maxLength: 12 },
        ),
        fc.constantFrom('asc' as const, 'desc' as const),
        async (ids, values, direction) => {
          const { engine } = await setup(
            ids.map((id, index) => ({
              id,
              properties:
                values[index] === undefined ? {} : { p: values[index] },
            })),
          );
          const query = engine
            .query()
            .orderBy({ field: { property: 'p' }, direction });
          const all = (await query.execute()).nodes.map((node) => node.id);
          const paged: string[] = [];
          let cursor: string | undefined;
          do {
            const page = await (
              cursor === undefined ? query : query.after(cursor)
            )
              .limit(2)
              .execute();
            paged.push(...page.nodes.map((node) => node.id));
            cursor = page.nextCursor;
          } while (cursor !== undefined);
          expect(paged).toEqual(all);
          expect(new Set(paged)).toEqual(new Set(ids));
        },
      ),
      { numRuns: 60 },
    );
  });

  it('entrega cada relación una vez y nunca antes que sus nodos', async () => {
    const { engine } = await setup(
      ['a', 'b', 'c', 'd'].map((id) => ({ id })),
      [
        { source: 'a', target: 'b' },
        { source: 'b', target: 'c' },
        { source: 'd', target: 'a' },
      ],
    );
    const query = engine
      .query()
      .nodes({ ids: ['a'] })
      .neighbors({ depth: 3 });
    const first = await query.limit(2).execute();
    expect(first.edges.map((edge) => edge.id)).toEqual(['a-b']);
    const second = await query.limit(2).after(first.nextCursor!).execute();
    expect(second.edges.map((edge) => edge.id).sort()).toEqual(['b-c', 'd-a']);
  });

  it('rechaza un cursor de otro orden', async () => {
    const { engine } = await setup([{ id: 'a' }]);
    await expect(
      engine.query().orderBy({ field: 'label' }).after('a').execute(),
    ).rejects.toThrow(/cursor/);
  });
});

describe('vecindarios', () => {
  it('no alcanza nodos a través de relaciones bajo el umbral', async () => {
    const { engine } = await setup(
      ['a', 'b', 'c'].map((id) => ({ id })),
      [
        { source: 'a', target: 'b', confidence: 0.1 },
        { source: 'b', target: 'c', confidence: 1 },
      ],
    );
    const result = await engine
      .query()
      .nodes({ ids: ['a'] })
      .neighbors({ depth: 2 })
      .minConfidence(0.5)
      .execute();
    expect(result.nodes.map((node) => node.id)).toEqual(['a']);
    expect(result.edges).toEqual([]);
  });

  it('maxVisitedNodes no deja relaciones hacia fuera y lee nodos por lotes', async () => {
    const { engine, storage } = await setup(
      ['a', 'b', 'c', 'd'].map((id) => ({ id })),
      ['b', 'c', 'd'].map((target) => ({ source: 'a', target })),
    );
    const getNodes = vi.spyOn(storage, 'getNodes');
    const result = await engine.neighborhood({
      nodeIds: ['a'],
      maxVisitedNodes: 3,
    });
    expect(result.nodes).toHaveLength(3);
    expect(result.edges).toHaveLength(2);
    expect(getNodes).toHaveBeenCalledTimes(2);
  });
});

describe('explain', () => {
  it('solo anuncia en el almacenamiento lo que se delega', async () => {
    const { engine } = await setup([]);
    const ids = (predicate: GraphFluentWherePredicate) =>
      engine
        .query()
        .where(predicate)
        .limit(1)
        .explain()
        .plan.steps.map((step) => step.id);
    expect(ids({ n: 1 })).toEqual([
      'list-all-nodes',
      'filter-where-storage',
      'order-results',
      'paginate-memory',
    ]);
    expect(ids({ or: [{ n: 1 }, { label: 'x' }] })).toEqual([
      'list-all-nodes',
      'filter-where-memory',
      'order-results',
      'paginate-memory',
    ]);
  });
});

describe('recorridos', () => {
  const graphArbitrary = fc.array(
    fc.record({
      source: fc.constantFrom('a', 'B', 'c', 'D', 'e'),
      target: fc.constantFrom('a', 'B', 'c', 'D', 'e'),
      directed: fc.boolean(),
    }),
    { maxLength: 12 },
  );

  it('nativo y genérico coinciden en grafos arbitrarios', async () => {
    await fc.assert(
      fc.asyncProperty(
        graphArbitrary,
        fc.constantFrom('in' as const, 'out' as const, 'both' as const),
        fc.integer({ min: 0, max: 4 }),
        fc.integer({ min: 1, max: 15 }),
        async (edges, direction, maxDepth, maxSteps) => {
          const { source } = await setup(
            ['a', 'B', 'c', 'D', 'e'].map((id) => ({ id })),
            edges.map((edge, index) => ({
              ...edge,
              id: `${index % 2 === 0 ? 'E' : 'e'}${String(index)}`,
            })),
          );
          const options = {
            startNodeIds: ['a', 'c'],
            direction,
            maxDepth,
            maxSteps,
          };
          expect(
            await collect(traverseGeneric(source, options, 'bfs')),
          ).toEqual(await collect(source.traverseNative!(options)));
        },
      ),
      { numRuns: 150 },
    );
  });

  it('la profundidad alcanza los mismos nodos que la anchura', async () => {
    await fc.assert(
      fc.asyncProperty(
        graphArbitrary,
        fc.integer({ min: 0, max: 4 }),
        async (edges, maxDepth) => {
          const { source } = await setup(
            ['a', 'B', 'c', 'D', 'e'].map((id) => ({ id })),
            edges.map((edge, index) => ({ ...edge, id: String(index) })),
          );
          const reach = async (order: 'bfs' | 'dfs') =>
            (
              await collect(
                traverseGeneric(
                  source,
                  { startNodeIds: ['a'], maxDepth },
                  order,
                ),
              )
            )
              .map((step) => step.replace(/:\d+$/, ''))
              .sort();
          expect(await reach('dfs')).toEqual(await reach('bfs'));
        },
      ),
      { numRuns: 150 },
    );
  });
});
