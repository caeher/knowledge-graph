import {
  KnowledgeGraphValidationError,
  type RetrievalHit,
  type RetrievalReranker,
} from '@caeher/knowledge-graph-contracts';
import { createInMemoryGraphStorage } from '@caeher/knowledge-graph-storage-memory';
import { describe, expect, it } from 'vitest';

import { createLocalGraphRag } from '../src/example-local-graphrag.js';

describe('retrieval provider', () => {
  it('cita cada fragmento con documento y rango', async () => {
    const graph = await createLocalGraphRag();
    const result = await graph.retrieve('GraphRAG cita fuentes', {
      mode: 'hybrid',
      tokenBudget: 256,
    });
    expect(result.chunks.length).toBeGreaterThan(0);
    for (const chunk of result.chunks) {
      expect(chunk.citation.documentId).toBe('doc-graphrag');
      expect(chunk.citation.textRange.end).toBeGreaterThan(
        chunk.citation.textRange.start,
      );
      expect(chunk.citation.chunkId).toBeDefined();
    }
    expect(result.evidence.length).toBeGreaterThan(0);
    expect(result.entities.some((entity) => entity.id === 'ent-graphrag')).toBe(
      true,
    );
  });

  it('no entrega chunks de otro tenant al expandir el grafo', async () => {
    const graph = await createLocalGraphRag();
    const result = await graph.retrieve('GraphRAG', {
      mode: 'graph',
      graphExpansionDepth: 2,
      tokenBudget: 512,
    });
    expect(result.chunks.some((chunk) => chunk.nodeId === 'chunk-secret')).toBe(
      false,
    );
    expect(result.entities.some((entity) => entity.id === 'ent-secret')).toBe(
      false,
    );
    expect(result.relations.some((rel) => rel.id === 'e-graphrag-secret')).toBe(
      false,
    );
  });

  it('rechaza un espacio de trabajo distinto', async () => {
    const graph = await createLocalGraphRag('ws-ok');
    await expect(
      graph.retrieval.retrieve(
        {
          query: 'GraphRAG',
          sources: { storage: createInMemoryGraphStorage() },
          access: { workspace: 'ws-other', metadata: { tenant: 'acme' } },
        },
        {
          signal: new AbortController().signal,
          workspace: { root: 'ws-ok' },
          executionId: 'mismatch',
          logger: {
            debug() {},
            info() {},
            warn() {},
            error() {},
          },
        },
      ),
    ).rejects.toBeInstanceOf(KnowledgeGraphValidationError);
  });

  it('reordena con un provider opcional y respeta el presupuesto de tokens', async () => {
    const preferFusion: RetrievalReranker = {
      async rerank(_query, hits) {
        const preferred = hits.filter((hit) => hit.nodeId === 'chunk-fusion');
        const rest = hits.filter((hit) => hit.nodeId !== 'chunk-fusion');
        return [...preferred, ...rest].map((hit, index) => ({
          ...hit,
          rank: index + 1,
        }));
      },
    };
    const graph = await createLocalGraphRag(undefined, preferFusion);
    const result = await graph.retrieve('GraphRAG fusion', {
      tokenBudget: 40,
    });
    expect(result.tokenCount).toBeLessThanOrEqual(40);
    expect(result.chunks[0]?.nodeId).toBe('chunk-fusion');
    const ranks = result.chunks.map((chunk: RetrievalHit) => chunk.rank);
    expect(ranks).toEqual([...ranks].sort((left, right) => left - right));
  });
});
