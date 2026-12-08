import { KnowledgeGraphCancelledError } from '@caeher/knowledge-graph-contracts';
import {
  normalizeEdgeInput,
  normalizeGraphSnapshotInput,
  normalizeNodeInput,
} from '@caeher/knowledge-graph-graph-model';
import { createInMemoryGraphStorage } from '@caeher/knowledge-graph-storage-memory';
import { createTestProcessingContext } from '@caeher/knowledge-graph-testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createGraphQueryEngine,
  createSnapshotGraphQuerySource,
  createStorageGraphQuerySource,
  traversalStepsEqual,
  traverseGeneric,
} from '../src/index.js';

async function collectSteps(
  generator: AsyncGenerator<
    import('@caeher/knowledge-graph-contracts').GraphStorageTraversalStep
  >,
): Promise<
  import('@caeher/knowledge-graph-contracts').GraphStorageTraversalStep[]
> {
  const steps = [];
  for await (const step of generator) {
    steps.push(step);
  }
  return steps;
}

describe('query-engine traversals', () => {
  let workspace: string;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('termina en grafos con ciclos y autorrelaciones', async () => {
    workspace = `qe-cycle-${crypto.randomUUID()}`;
    const storage = createInMemoryGraphStorage();
    const ctx = createTestProcessingContext(workspace);
    await storage.upsertNodes(
      [
        normalizeNodeInput({ id: 'n-a', type: 'entity', label: 'A' }),
        normalizeNodeInput({ id: 'n-b', type: 'entity', label: 'B' }),
      ],
      ctx,
    );
    await storage.upsertEdges(
      [
        normalizeEdgeInput({
          id: 'e-ab',
          source: 'n-a',
          target: 'n-b',
          type: 'LINK',
        }),
        normalizeEdgeInput({
          id: 'e-ba',
          source: 'n-b',
          target: 'n-a',
          type: 'LINK',
        }),
        normalizeEdgeInput({
          id: 'e-loop',
          source: 'n-a',
          target: 'n-a',
          type: 'SELF',
        }),
      ],
      ctx,
    );
    const engine = createGraphQueryEngine(
      createStorageGraphQuerySource({ storage, ctx }),
    );
    const steps = await collectSteps(
      engine.traverseBfs({
        startNodeIds: ['n-a'],
        maxDepth: 5,
        maxSteps: 20,
      }),
    );
    expect(steps.length).toBeGreaterThan(0);
    expect(steps.length).toBeLessThanOrEqual(20);
  });

  it('agrupa vecinos por lote en cada nivel de vecindario', async () => {
    workspace = `qe-batch-${crypto.randomUUID()}`;
    const storage = createInMemoryGraphStorage();
    const ctx = createTestProcessingContext(workspace);
    await storage.upsertNodes(
      ['n-0', 'n-1', 'n-2', 'n-3'].map((id) =>
        normalizeNodeInput({ id, type: 'entity', label: id }),
      ),
      ctx,
    );
    await storage.upsertEdges(
      [
        normalizeEdgeInput({
          id: 'e-01',
          source: 'n-0',
          target: 'n-1',
          type: 'NEXT',
        }),
        normalizeEdgeInput({
          id: 'e-02',
          source: 'n-0',
          target: 'n-2',
          type: 'NEXT',
        }),
        normalizeEdgeInput({
          id: 'e-13',
          source: 'n-1',
          target: 'n-3',
          type: 'NEXT',
        }),
        normalizeEdgeInput({
          id: 'e-23',
          source: 'n-2',
          target: 'n-3',
          type: 'NEXT',
        }),
      ],
      ctx,
    );
    const spy = vi.spyOn(storage, 'getNeighbors');
    const engine = createGraphQueryEngine(
      createStorageGraphQuerySource({ storage, ctx }),
    );
    await engine.neighborhood({ nodeIds: ['n-0'], depth: 2 });
    expect(spy.mock.calls.length).toBe(2);
    const secondBatch = spy.mock.calls[1]?.[0]?.nodeIds.length ?? 0;
    expect(secondBatch).toBeGreaterThan(1);
  });

  it('cancela el recorrido con AbortSignal', async () => {
    workspace = `qe-abort-${crypto.randomUUID()}`;
    const snapshot = normalizeGraphSnapshotInput({
      nodes: [normalizeNodeInput({ id: 'n-0', type: 'entity', label: '0' })],
      edges: [],
    });
    const controller = new AbortController();
    const engine = createGraphQueryEngine(
      createSnapshotGraphQuerySource({
        snapshot,
        signal: controller.signal,
      }),
    );
    controller.abort();
    await expect(
      collectSteps(
        engine.traverseBfs({
          startNodeIds: ['n-0'],
          maxSteps: 100,
        }),
      ),
    ).rejects.toBeInstanceOf(KnowledgeGraphCancelledError);
  });

  it('respeta maxVisitedNodes', async () => {
    const snapshot = normalizeGraphSnapshotInput({
      nodes: ['n-0', 'n-1', 'n-2', 'n-3'].map((id) =>
        normalizeNodeInput({ id, type: 'entity', label: id }),
      ),
      edges: [
        normalizeEdgeInput({
          id: 'e-01',
          source: 'n-0',
          target: 'n-1',
          type: 'NEXT',
        }),
        normalizeEdgeInput({
          id: 'e-12',
          source: 'n-1',
          target: 'n-2',
          type: 'NEXT',
        }),
        normalizeEdgeInput({
          id: 'e-23',
          source: 'n-2',
          target: 'n-3',
          type: 'NEXT',
        }),
      ],
    });
    const engine = createGraphQueryEngine(
      createSnapshotGraphQuerySource({ snapshot }),
    );
    const limited = await collectSteps(
      engine.traverseBfs({
        startNodeIds: ['n-0'],
        maxVisitedNodes: 2,
        maxSteps: 50,
      }),
    );
    const nodeSteps = limited.filter((step) => step.kind === 'node');
    expect(nodeSteps.length).toBeLessThanOrEqual(2);
  });

  it('el recorrido genérico coincide con el nativo en BFS', async () => {
    workspace = `qe-native-${crypto.randomUUID()}`;
    const storage = createInMemoryGraphStorage();
    const ctx = createTestProcessingContext(workspace);
    await storage.upsertNodes(
      [
        normalizeNodeInput({ id: 'n-tr-0', type: 'entity', label: '0' }),
        normalizeNodeInput({ id: 'n-tr-1', type: 'entity', label: '1' }),
        normalizeNodeInput({ id: 'n-tr-2', type: 'entity', label: '2' }),
      ],
      ctx,
    );
    await storage.upsertEdges(
      [
        normalizeEdgeInput({
          id: 'e-tr-01',
          source: 'n-tr-0',
          target: 'n-tr-1',
          type: 'NEXT',
        }),
        normalizeEdgeInput({
          id: 'e-tr-12',
          source: 'n-tr-1',
          target: 'n-tr-2',
          type: 'NEXT',
        }),
      ],
      ctx,
    );
    const source = createStorageGraphQuerySource({ storage, ctx });
    const native = await collectSteps(
      engineTraverseNative(source, {
        startNodeIds: ['n-tr-0'],
        maxDepth: 3,
        maxSteps: 20,
      }),
    );
    const generic = await collectSteps(
      traverseGeneric(
        source,
        {
          startNodeIds: ['n-tr-0'],
          maxDepth: 3,
          maxSteps: 20,
        },
        'bfs',
      ),
    );
    expect(traversalStepsEqual(native, generic)).toBe(true);
  });
});

async function* engineTraverseNative(
  source: ReturnType<typeof createStorageGraphQuerySource>,
  options: {
    readonly startNodeIds: readonly string[];
    readonly maxDepth: number;
    readonly maxSteps: number;
  },
) {
  if (source.traverseNative === undefined) {
    throw new Error('native traversal unavailable');
  }
  for await (const step of source.traverseNative({
    startNodeIds: options.startNodeIds,
    direction: 'out',
    maxDepth: options.maxDepth,
    maxSteps: options.maxSteps,
  })) {
    yield step;
  }
}
