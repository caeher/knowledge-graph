import type {
  EmbeddingProvider,
  ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import {
  createDeterministicEmbeddingProvider,
  cosineSimilarity,
} from '@caeher/knowledge-graph-contracts';
import { describe, expect, it, vi } from 'vitest';

import {
  chunkDocument,
  createApproximateTokenCounter,
  createChunkingProvider,
} from '../src/index.js';

function emptyParsedDocument(sourceLength: number) {
  return {
    sourceLength,
    metadata: {},
    blocks: [],
    sections: [],
    links: [],
    tags: [],
  };
}

function createTestContext(): ProcessingContext {
  const noop = () => {};
  return {
    signal: new AbortController().signal,
    workspace: { root: process.cwd() },
    executionId: 'semantic-chunking-test',
    logger: { debug: noop, info: noop, warn: noop, error: noop },
  };
}

const testEmbeddingSpace = {
  model: 'semantic-chunking-test',
  dimensions: 16,
  normalization: 'unit' as const,
};

describe('semantic chunking', () => {
  it('splits when two distinct topics change', async () => {
    const cooking = [
      'La paella valenciana usa arroz bomba y azafrán.',
      'El sofrito de tomate aporta el sabor base del plato.',
      'Las paelleras de hierro distribuyen mejor el calor.',
    ].join(' ');
    const quantum = [
      'Los qubits en superposición habilitan algoritmos cuánticos.',
      'La decoherencia limita el tamaño útil de un procesador cuántico.',
      'El entrelazamiento distribuye correlaciones no clásicas.',
    ].join(' ');
    const source = `${cooking} ${quantum}`;
    const embeddingProvider = createDeterministicEmbeddingProvider({
      space: testEmbeddingSpace,
    });
    const ctx = createTestContext();
    const { chunks } = await chunkDocument(
      {
        documentId: 'doc-semantic-topics',
        source,
        parsed: emptyParsedDocument(source.length),
      },
      {
        strategy: 'semantic',
        maxTokens: 200,
        overlapTokens: 0,
        embeddingProvider,
        processingContext: ctx,
        semantic: {
          breakpoint: { mode: 'percentile', percentile: 25 },
          windowSentences: 1,
        },
        tokenCounter: createApproximateTokenCounter(4),
      },
    );

    expect(chunks.length).toBeGreaterThanOrEqual(2);
    const joined = chunks.map((chunk) => chunk.text).join('\n');
    expect(joined).toContain('paella');
    expect(joined).toContain('qubits');
    const cookingOnly = chunks.find(
      (chunk) =>
        chunk.text.includes('paella') && !chunk.text.includes('qubits'),
    );
    expect(cookingOnly).toBeDefined();
  });

  it('respects max token budget with recursive refinement', async () => {
    const sentence = 'palabra '.repeat(8).trim() + '.';
    const source = Array.from({ length: 12 }, () => sentence).join(' ');
    const tokenCounter = createApproximateTokenCounter(1);
    const embeddingProvider = createDeterministicEmbeddingProvider({
      space: testEmbeddingSpace,
    });
    const { chunks } = await chunkDocument(
      {
        documentId: 'doc-semantic-max',
        source,
        parsed: emptyParsedDocument(source.length),
      },
      {
        strategy: 'semantic',
        maxTokens: 20,
        overlapTokens: 0,
        embeddingProvider,
        processingContext: createTestContext(),
        semantic: {
          breakpoint: { mode: 'threshold', threshold: 0.99 },
        },
        tokenCounter,
      },
    );
    for (const chunk of chunks) {
      expect(tokenCounter.count(chunk.text)).toBeLessThanOrEqual(20);
    }
    expect(chunks.length).toBeGreaterThan(1);
  });

  it('uses any injected EmbeddingProvider', async () => {
    const left = [1, 0, 0];
    const right = [0, 1, 0];
    const embed = vi.fn(async () => ({
      model: 'mock',
      vectors: [left, left, right, right] as const,
    }));
    const provider: EmbeddingProvider = {
      name: 'mock-embedding',
      version: '1.0.0',
      kind: 'embedding',
      execution: 'local',
      capabilities: ['batch'],
      embeddingVectorSpace: {
        model: 'mock',
        dimensions: 3,
        normalization: 'none',
      },
      embed,
    };
    const source = 'Alpha one. Alpha two. Beta one. Beta two.';
    const { chunks } = await chunkDocument(
      {
        documentId: 'doc-mock-embed',
        source,
        parsed: emptyParsedDocument(source.length),
      },
      {
        strategy: 'semantic',
        maxTokens: 500,
        embeddingProvider: provider,
        processingContext: createTestContext(),
        semantic: {
          breakpoint: { mode: 'threshold', threshold: 0.5 },
          windowSentences: 1,
        },
        tokenCounter: createApproximateTokenCounter(1),
      },
    );
    expect(embed).toHaveBeenCalled();
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    const boundarySimilarity = cosineSimilarity(left, right);
    expect(boundarySimilarity).toBeLessThan(0.5);
  });

  it('maps chunk ranges to exact original text', async () => {
    const source =
      'Tema A primero. Tema A sigue. Tema B cambia. Tema B continúa.';
    const embeddingProvider = createDeterministicEmbeddingProvider({
      space: testEmbeddingSpace,
    });
    const { chunks } = await chunkDocument(
      {
        documentId: 'doc-range',
        source,
        parsed: emptyParsedDocument(source.length),
      },
      {
        strategy: 'semantic',
        embeddingProvider,
        processingContext: createTestContext(),
      },
    );
    for (const chunk of chunks) {
      expect(source.slice(chunk.range.start, chunk.range.end)).toBe(chunk.text);
    }
  });
});

describe('chunking provider semantic capability', () => {
  it('advertises semantic when an embedding provider is configured', () => {
    const withoutEmbedding = createChunkingProvider();
    expect(withoutEmbedding.capabilities).not.toContain('semantic');

    const withEmbedding = createChunkingProvider({
      embeddingProvider: createDeterministicEmbeddingProvider({
        space: testEmbeddingSpace,
      }),
      strategy: 'semantic',
    });
    expect(withEmbedding.capabilities).toContain('semantic');
  });
});
