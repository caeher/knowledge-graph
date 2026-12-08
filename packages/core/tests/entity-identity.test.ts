import {
  KnowledgeGraphValidationError,
  type VectorCollectionSpec,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import { deriveEdgeId } from '@caeher/knowledge-graph-graph-model';
import { describe, expect, it, vi } from 'vitest';

import { createKnowledgeGraph } from '../src/index.js';

const TEST_VECTOR_COLLECTION: VectorCollectionSpec = {
  name: 'nodes',
  vectorSpace: {
    model: 'test',
    dimensions: 3,
    metric: 'cosine',
    normalization: 'none',
  },
};

describe('entity identity merge, split and review', () => {
  async function setupGraph() {
    const graph = createKnowledgeGraph();
    await graph.initialize();
    const vectors = graph.requireProvider(
      'vector-storage',
    ) as VectorStorageProvider;
    const ctx = graph.createProcessingContext();
    await vectors.ensureCollection(TEST_VECTOR_COLLECTION, ctx);
    return graph;
  }

  it('splits a fresh merge and restores original nodes and relationships', async () => {
    const graph = await setupGraph();

    await graph.nodes.add({
      id: 'js',
      label: 'JavaScript',
      type: 'technology',
    });
    await graph.nodes.add({ id: 'js-alias', label: 'JS', type: 'technology' });
    await graph.nodes.add({
      id: 'ecma',
      label: 'ECMAScript',
      type: 'technology',
    });
    await graph.nodes.add({ id: 'web', label: 'Web', type: 'concept' });

    await graph.edges.add({
      source: 'js-alias',
      target: 'web',
      type: 'RELATED_TO',
      provenance: [{ origin: 'manual', method: 'from-js-alias' }],
    });
    await graph.edges.add({
      source: 'ecma',
      target: 'web',
      type: 'RELATED_TO',
      provenance: [{ origin: 'manual', method: 'from-ecma' }],
    });

    const merged = vi.fn();
    graph.events.on('node:merged', merged);

    const mergeResult = await graph.entities.merge({
      sourceIds: ['js', 'js-alias', 'ecma'],
      canonicalId: 'js',
      score: 0.92,
      evidence: [{ origin: 'manual', method: 'review-confirm' }],
      authorship: { kind: 'manual', actor: 'tester' },
      properties: 'combine-unique-arrays',
    });

    expect(merged).toHaveBeenCalledOnce();
    expect(await graph.entities.resolve('js-alias')).toBe('js');
    expect(await graph.entities.get('ecma')).toMatchObject({ id: 'js' });

    const unifiedEdgeId = await deriveEdgeId({
      sourceId: 'js',
      targetId: 'web',
      type: 'RELATED_TO',
    });
    const unifiedEdge = await graph.edges.get(unifiedEdgeId);
    expect(unifiedEdge?.provenance).toHaveLength(2);

    const split = await graph.entities.split(mergeResult.record.id);
    expect(split.restoredNodeIds).toEqual(
      expect.arrayContaining(['js', 'js-alias', 'ecma']),
    );

    expect(await graph.nodes.has('js-alias')).toBe(true);
    expect(await graph.nodes.has('ecma')).toBe(true);

    const aliasEdgeId = await deriveEdgeId({
      sourceId: 'js-alias',
      targetId: 'web',
      type: 'RELATED_TO',
    });
    const restoredAliasEdge = await graph.edges.get(aliasEdgeId);
    expect(
      restoredAliasEdge?.provenance.some(
        (item) => item.method === 'from-js-alias',
      ),
    ).toBe(true);
  });

  it('does not re-propose or auto-merge rejected pairs', async () => {
    const graph = await setupGraph();
    await graph.nodes.add({ id: 'java', label: 'Java', type: 'technology' });
    await graph.nodes.add({
      id: 'javascript',
      label: 'JavaScript',
      type: 'technology',
    });

    const propose1 = await graph.entities.review.propose({
      sourceIds: ['java', 'javascript'],
      score: 0.8,
    });
    expect(propose1.accepted).toBe(true);
    await graph.entities.review.reject(propose1.candidate!.id);

    const propose2 = await graph.entities.review.propose({
      sourceIds: ['java', 'javascript'],
    });
    expect(propose2.accepted).toBe(false);

    await expect(
      graph.entities.merge({
        sourceIds: ['java', 'javascript'],
        authorship: { kind: 'automatic' },
      }),
    ).rejects.toThrow(KnowledgeGraphValidationError);
  });

  it('resolves legacy ids to the canonical entity after merge', async () => {
    const graph = await setupGraph();
    await graph.nodes.add({ id: 'canon', label: 'Canonical', type: 'concept' });
    await graph.nodes.add({ id: 'legacy', label: 'Legacy', type: 'concept' });

    await graph.entities.merge({
      sourceIds: ['canon', 'legacy'],
      authorship: { kind: 'manual' },
    });

    expect(await graph.entities.resolve('legacy')).toBe('canon');
    const node = await graph.entities.get('legacy');
    expect(node?.label).toBe('Canonical');
  });

  it('unifies duplicate relationships accumulating evidence', async () => {
    const graph = await setupGraph();
    await graph.nodes.add({ id: 'left', label: 'Left', type: 'entity' });
    await graph.nodes.add({ id: 'right-a', label: 'Right A', type: 'entity' });
    await graph.nodes.add({ id: 'right-b', label: 'Right B', type: 'entity' });
    await graph.nodes.add({ id: 'target', label: 'Target', type: 'entity' });

    await graph.edges.add({
      source: 'left',
      target: 'target',
      type: 'USES',
      provenance: [{ origin: 'extracted', documentId: 'd1' }],
    });
    await graph.edges.add({
      source: 'right-a',
      target: 'target',
      type: 'USES',
      provenance: [{ origin: 'extracted', documentId: 'd2' }],
    });
    await graph.edges.add({
      source: 'right-b',
      target: 'target',
      type: 'USES',
      provenance: [{ origin: 'extracted', documentId: 'd3' }],
    });

    await graph.entities.merge({
      sourceIds: ['left', 'right-a', 'right-b'],
      canonicalId: 'left',
      authorship: { kind: 'manual' },
    });

    const edgeId = await deriveEdgeId({
      sourceId: 'left',
      targetId: 'target',
      type: 'USES',
    });
    const edge = await graph.edges.get(edgeId);
    const documentIds = edge?.provenance
      .map((item) => item.documentId)
      .filter((id): id is string => id !== undefined)
      .sort();
    expect(documentIds).toEqual(['d1', 'd2', 'd3']);
    expect(edge?.provenance.length).toBeGreaterThanOrEqual(3);
  });

  it('records merge provenance and supports manual review confirm', async () => {
    const graph = await setupGraph();
    await graph.nodes.add({ id: 'a', label: 'A', type: 'entity' });
    await graph.nodes.add({ id: 'b', label: 'B', type: 'entity' });

    const proposal = await graph.entities.review.propose({
      sourceIds: ['a', 'b'],
      score: 0.7,
      evidence: [{ origin: 'inferred', method: 'fuzzy' }],
    });
    const result = await graph.entities.review.confirm(proposal.candidate!.id, {
      authorship: { kind: 'manual', actor: 'reviewer' },
    });

    expect(result.record.authorship).toEqual({
      kind: 'manual',
      actor: 'reviewer',
    });
    expect(result.record.score).toBe(0.7);
    expect(result.record.evidence).toEqual([
      { origin: 'inferred', method: 'fuzzy' },
    ]);
  });

  async function addTechnologies(
    graph: Awaited<ReturnType<typeof setupGraph>>,
    ...ids: string[]
  ) {
    for (const id of ids) {
      await graph.nodes.add({ id, label: id, type: 'technology' });
    }
  }

  it('rejects an automatic merge that joins a rejected pair transitively', async () => {
    const graph = await setupGraph();
    await addTechnologies(graph, 'a', 'b', 'c');
    const { candidate } = await graph.entities.review.propose({
      sourceIds: ['a', 'c'],
    });
    await graph.entities.review.reject(candidate!.id);
    await graph.entities.merge({
      sourceIds: ['a', 'b'],
      canonicalId: 'b',
      authorship: { kind: 'automatic' },
    });
    await expect(
      graph.entities.merge({
        sourceIds: ['b', 'c'],
        authorship: { kind: 'automatic' },
      }),
    ).rejects.toThrow();
  });

  it('keeps relationships added after the merge when splitting', async () => {
    const graph = await setupGraph();
    await addTechnologies(graph, 'a', 'b', 'c');
    const { record } = await graph.entities.merge({
      sourceIds: ['a', 'b'],
      canonicalId: 'a',
      authorship: { kind: 'manual' },
    });
    const later = await graph.edges.add({
      source: 'a',
      target: 'c',
      type: 'RELATED_TO',
    });
    await graph.entities.split(record.id);
    expect(await graph.nodes.has('b')).toBe(true);
    expect(await graph.edges.has(later.id)).toBe(true);
  });

  it('refuses to split a merge that a later one builds on', async () => {
    const graph = await setupGraph();
    await addTechnologies(graph, 'a', 'b', 'c');
    const merge = (other: string) =>
      graph.entities.merge({
        sourceIds: ['a', other],
        canonicalId: 'a',
        authorship: { kind: 'manual' },
      });
    const first = await merge('b');
    const second = await merge('c');
    await expect(graph.entities.split(first.record.id)).rejects.toThrow();
    await graph.entities.split(second.record.id);
    await graph.entities.split(first.record.id);
    expect(await graph.nodes.has('b')).toBe(true);
  });
});
