import { describe, expect, it } from 'vitest';

import {
  Bm25Index,
  createBm25SimilarityProvider,
  rebuildBm25Index,
} from '../src/index.js';

type CorpusOperation =
  | { readonly op: 'add'; readonly id: string; readonly text: string }
  | { readonly op: 'update'; readonly id: string; readonly text: string }
  | { readonly op: 'remove'; readonly id: string };

function applyOperations(
  index: Bm25Index,
  operations: readonly CorpusOperation[],
): void {
  for (const operation of operations) {
    switch (operation.op) {
      case 'add':
        index.addDocument(operation.id, operation.text);
        break;
      case 'update':
        index.updateDocument(operation.id, operation.text);
        break;
      case 'remove':
        index.removeDocument(operation.id);
        break;
      default: {
        const _exhaustive: never = operation;
        return _exhaustive;
      }
    }
  }
}

describe('BM25 similarity', () => {
  it('prioriza documentos con términos de la consulta', () => {
    const provider = createBm25SimilarityProvider();
    const graphDoc =
      'graph databases connect nodes edges and properties for traversal queries';
    const cookingDoc =
      'paella rice saffron broth and seafood cooking traditions in valencia';
    provider.addDocument('graph', graphDoc);
    provider.addDocument('cooking', cookingDoc);

    const scored = provider.scoreCandidates('graph traversal nodes', [
      { id: 'graph', value: graphDoc },
      { id: 'cooking', value: cookingDoc },
    ]);
    expect(scored[0]!.score).toBeGreaterThan(scored[1]!.score);
    expect(
      provider.scoreIndexedDocument('graph traversal nodes', 'graph'),
    ).toBeCloseTo(scored[0]!.score, 12);
  });

  it('coincide con un índice reconstruido tras operaciones incrementales', () => {
    const incremental = new Bm25Index();
    const operations: CorpusOperation[] = [
      {
        op: 'add',
        id: 'a',
        text: 'vector indexes support cosine similarity search',
      },
      {
        op: 'add',
        id: 'b',
        text: 'bm25 ranking blends term frequency and document length',
      },
      {
        op: 'update',
        id: 'a',
        text: 'vector indexes support cosine dot and euclidean metrics',
      },
      { op: 'remove', id: 'b' },
      {
        op: 'add',
        id: 'c',
        text: 'knowledge graphs combine entities relationships and communities',
      },
    ];
    applyOperations(incremental, operations);

    const rebuilt = rebuildBm25Index(incremental.snapshot());
    const query = 'cosine vector metrics';

    expect(rebuilt.size).toBe(incremental.size);
    for (const documentId of incremental.snapshot().documentIds) {
      const incrementalScore = incremental.scoreDocument(query, documentId);
      const rebuiltScore = rebuilt.scoreDocument(query, documentId);
      expect(incrementalScore).toBeCloseTo(rebuiltScore, 12);
    }
  });

  it('evita NaN con consultas o documentos vacíos', () => {
    const provider = createBm25SimilarityProvider();
    provider.addDocument('doc', 'non empty corpus document');
    const score = provider.compare('', '   ');
    expect(score).toBe(0);
    expect(Number.isNaN(score)).toBe(false);
  });
});
