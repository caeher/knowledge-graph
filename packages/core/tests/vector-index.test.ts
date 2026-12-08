import {
  createDeterministicEmbeddingProvider,
  deriveEmbeddingCollectionName,
  deriveEmbeddingReindexStagingCollectionName,
  toVectorCollectionVectorSpace,
  type CacheProvider,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import { describe, expect, it } from 'vitest';

import {
  createKnowledgeGraph,
  createProviderExecutor,
  createVectorIndexStage,
} from '../src/index.js';
import {
  indexVectorItems,
  reindexVectorItems,
  resolveVectorSearchCollection,
} from '../src/vectors/vector-index-service.js';
import { saveVectorIndexWorkspaceState } from '../src/vectors/vector-index-state.js';

const SPACE_A = {
  model: 'embed-a',
  dimensions: 8,
  normalization: 'l2' as const,
};

const SPACE_B = {
  model: 'embed-b',
  dimensions: 8,
  normalization: 'l2' as const,
};

async function createHarness(
  workspace: string,
  space: typeof SPACE_A,
  options?: { readonly onEmbedCall?: () => void },
) {
  let calls = 0;
  const embedding = createDeterministicEmbeddingProvider({
    name: 'demo',
    space,
    onEmbedCall() {
      calls += 1;
      options?.onEmbedCall?.();
    },
  });
  const graph = createKnowledgeGraph({ workspace });
  graph.providers.register({
    kind: 'embedding',
    name: 'demo',
    provider: embedding,
  });
  graph.providers.setDefault('embedding', 'demo');
  await graph.initialize();
  const deps = {
    registry: graph.providers,
    executor: createProviderExecutor(),
    limits: graph.limits,
  };
  return {
    graph,
    deps,
    ctx: graph.createProcessingContext(),
    vectors: () =>
      graph.requireProvider('vector-storage') as VectorStorageProvider,
    getCalls: () => calls,
  };
}

describe('vector indexing', () => {
  it('deduplica textos idénticos en una sola llamada al modelo', async () => {
    const harness = await createHarness('ws-dedupe', SPACE_A);
    const text = 'mismo contenido';
    await indexVectorItems(
      harness.deps,
      [
        { id: 'a', text, nodeKind: 'chunk', documentId: 'd1' },
        { id: 'b', text, nodeKind: 'entity', documentId: 'd1' },
      ],
      harness.ctx,
    );
    expect(harness.getCalls()).toBe(1);
  });

  it('mantiene la colección activa anterior durante una reindexación parcial', async () => {
    const harness = await createHarness('ws-active', SPACE_A);
    const items = [
      { id: 'c1', text: 'alpha', nodeKind: 'chunk' as const, documentId: 'd1' },
    ];
    await indexVectorItems(harness.deps, items, harness.ctx);
    const activeBefore = await resolveVectorSearchCollection(
      harness.deps,
      harness.ctx,
    );
    const targetCollection = deriveEmbeddingCollectionName(SPACE_B);
    await saveVectorIndexWorkspaceState(
      harness.deps.registry.get('cache') as CacheProvider,
      harness.ctx,
      {
        activeCollection: activeBefore,
        activeVectorSpace: toVectorCollectionVectorSpace(SPACE_A),
        pendingReindex: {
          reindexId: 'reindex-test',
          stagingCollection: deriveEmbeddingReindexStagingCollectionName(
            targetCollection,
            'reindex-test',
          ),
          targetCollection,
          targetVectorSpace: toVectorCollectionVectorSpace(SPACE_B),
          processedIds: ['bulk-0'],
          totalItems: 4,
        },
      },
    );
    expect(await resolveVectorSearchCollection(harness.deps, harness.ctx)).toBe(
      activeBefore,
    );
  });

  it('reanuda una reindexación interrumpida', async () => {
    const harness = await createHarness('ws-resume', SPACE_A);
    const items = Array.from({ length: 40 }, (_, index) => ({
      id: `item-${String(index)}`,
      text: `texto ${String(index)}`,
      nodeKind: 'chunk' as const,
      documentId: 'doc',
    }));

    await indexVectorItems(harness.deps, items.slice(0, 5), harness.ctx);
    harness.deps.registry.replace('embedding', 'demo', {
      kind: 'embedding',
      name: 'demo',
      provider: createDeterministicEmbeddingProvider({
        name: 'demo',
        space: SPACE_B,
      }),
    });
    const targetCollection = deriveEmbeddingCollectionName(SPACE_B);
    const vectors = harness.vectors();
    await vectors.ensureCollection(
      {
        name: deriveEmbeddingReindexStagingCollectionName(
          targetCollection,
          'resume-test',
        ),
        vectorSpace: toVectorCollectionVectorSpace(SPACE_B),
      },
      harness.ctx,
    );
    await saveVectorIndexWorkspaceState(
      harness.deps.registry.get('cache') as CacheProvider,
      harness.ctx,
      {
        activeCollection: deriveEmbeddingCollectionName(SPACE_A),
        activeVectorSpace: toVectorCollectionVectorSpace(SPACE_A),
        pendingReindex: {
          reindexId: 'resume-test',
          stagingCollection: deriveEmbeddingReindexStagingCollectionName(
            targetCollection,
            'resume-test',
          ),
          targetCollection,
          targetVectorSpace: toVectorCollectionVectorSpace(SPACE_B),
          processedIds: items.slice(0, 32).map((item) => item.id),
          totalItems: items.length,
        },
      },
    );
    const resumed = await reindexVectorItems(
      harness.deps,
      { items },
      harness.ctx,
    );
    expect(resumed.resumed).toBe(true);
    expect(resumed.collection).toBe(deriveEmbeddingCollectionName(SPACE_B));
    expect(resumed.indexed).toBeGreaterThan(0);
  });

  it('no reembeddea chunks cuyo contentHash no cambió', async () => {
    const harness = await createHarness('ws-skip-hash', SPACE_A);
    const items = [
      { id: 'c0', text: 'alpha', nodeKind: 'chunk' as const, documentId: 'd1' },
      { id: 'c1', text: 'beta', nodeKind: 'chunk' as const, documentId: 'd1' },
    ];
    await indexVectorItems(harness.deps, items, harness.ctx);
    expect(harness.getCalls()).toBe(1);

    const cache = harness.graph.requireProvider('cache') as CacheProvider;
    await cache.invalidateByTags(
      ['kind:embedding'],
      { namespace: 'embedding-results' },
      harness.ctx,
    );
    await indexVectorItems(harness.deps, items, harness.ctx);
    expect(harness.getCalls()).toBe(1);

    await indexVectorItems(
      harness.deps,
      [
        items[0]!,
        { id: 'c1', text: 'gamma', nodeKind: 'chunk', documentId: 'd1' },
      ],
      harness.ctx,
    );
    expect(harness.getCalls()).toBe(2);
  });

  it('expone la etapa de pipeline vector-index', async () => {
    const harness = await createHarness('ws-stage', SPACE_A);
    const stage = createVectorIndexStage(harness.deps);
    expect(stage.id).toBe('vector-index');
    expect(stage.requiresProviders?.map((entry) => entry.kind)).toEqual([
      'embedding',
      'vector-storage',
    ]);
  });
});
