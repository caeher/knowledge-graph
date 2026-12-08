import {
  createDeterministicEmbeddingProvider,
  type ParsedBlock,
} from '@caeher/knowledge-graph-contracts';
import { parseMarkdownDocument } from '@caeher/knowledge-graph-provider-parser-markdown';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  chunkDocument,
  createApproximateTokenCounter,
  normalizeSourceText,
  type ChunkingStrategy,
} from '../src/index.js';

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const noop = () => undefined;
const processingContext = {
  signal: new AbortController().signal,
  workspace: { root: 'w' },
  executionId: 'e',
  logger: { debug: noop, info: noop, warn: noop, error: noop },
};
const counter = createApproximateTokenCounter(1);

function atomicBlocks(blocks: readonly ParsedBlock[]): ParsedBlock[] {
  return blocks.flatMap((block) =>
    block.kind === 'code_block' || block.kind === 'table'
      ? [block]
      : 'children' in block
        ? atomicBlocks(block.children)
        : [],
  );
}

const fragment = fc.constantFrom(
  '# Título\n\n',
  '## Sub\r\n\r\n',
  'Una frase corta. ',
  'Otra frase, algo más larga que la anterior! ',
  '\n\n',
  '- uno\n- dos\n  - tres\n\n',
  '> cita\n> sigue\n\n',
  '\n\n```ts\nconst a = 1;\n```\n\n',
  '\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n',
  '👩‍👩‍👧',
  'e\u0301',
  '    ',
  'palabralarguísimasinespacios',
);

describe.each<ChunkingStrategy>(['fixed', 'recursive', 'semantic'])(
  'garantías de la estrategia %s',
  (strategy) => {
    it('respeta rangos, tamaño, grafemas, bloques y contenido', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(fragment, { minLength: 1, maxLength: 25 }),
          fc.integer({ min: 12, max: 90 }),
          fc.integer({ min: 0, max: 30 }),
          async (fragments, maxTokens, overlapTokens) => {
            const source = fragments.join('');
            const { document } = parseMarkdownDocument({ content: source });
            const { chunks } = await chunkDocument(
              { documentId: 'd', source, parsed: document },
              {
                strategy,
                maxTokens,
                overlapTokens,
                tokenCounter: counter,
                processingContext,
                embeddingProvider: createDeterministicEmbeddingProvider({
                  space: { model: 'm', dimensions: 8, normalization: 'unit' },
                }),
              },
            );
            const boundaries = new Set([source.length]);
            for (const { index } of segmenter.segment(source)) {
              boundaries.add(index);
            }
            const covered = new Set<number>();
            for (const { text, range } of chunks) {
              expect(source.slice(range.start, range.end)).toBe(text);
              expect(counter.count(text)).toBeLessThanOrEqual(maxTokens);
              expect(text.trim()).not.toBe('');
              expect(boundaries.has(range.start)).toBe(true);
              expect(boundaries.has(range.end)).toBe(true);
              for (let index = range.start; index < range.end; index += 1) {
                covered.add(index);
              }
            }
            for (let index = 0; index < source.length; index += 1) {
              if (/\S/u.test(source[index]!)) {
                expect(covered.has(index)).toBe(true);
              }
            }
            for (const { range } of atomicBlocks(document.blocks)) {
              const text = source.slice(range.start, range.end).trim();
              if (counter.count(text) <= maxTokens) {
                expect(chunks.some((chunk) => chunk.text.includes(text))).toBe(
                  true,
                );
              }
            }
            expect(new Set(chunks.map((chunk) => chunk.id)).size).toBe(
              chunks.length,
            );
          },
        ),
        { numRuns: 200 },
      );
    });
  },
);

describe('segmentación recursiva', () => {
  it('agrupa piezas pequeñas y aplica el solapamiento', async () => {
    const source = Array.from(
      { length: 60 },
      (_, index) => `palabra${String(index)}`,
    ).join(' ');
    const { document } = parseMarkdownDocument({ content: source });
    const { chunks } = await chunkDocument(
      { documentId: 'd', source, parsed: document },
      { maxTokens: 100, overlapTokens: 20, tokenCounter: counter },
    );
    expect(chunks.length).toBeLessThan(9);
    chunks.slice(1).forEach((chunk, index) => {
      const overlap = chunks[index]!.range.end - chunk.range.start;
      expect(overlap).toBeGreaterThan(5);
      expect(overlap).toBeLessThanOrEqual(20);
    });
  });

  it('procesa un documento grande en tiempo razonable', async () => {
    const source = 'Una frase normal de prueba. '.repeat(20_000);
    const { document } = parseMarkdownDocument({ content: '' });
    const started = performance.now();
    await chunkDocument({ documentId: 'd', source, parsed: document });
    expect(performance.now() - started).toBeLessThan(10_000);
  }, 20_000);
});

describe('normalizeSourceText', () => {
  it('une guiones con CRLF y sangría, pero no listas ni separadores', () => {
    const normalize = (source: string) => normalizeSourceText({ source }).text;
    expect(normalize('knowl-\r\n   edge')).toBe('knowledge');
    expect(normalize('---\ntexto')).toBe('---\ntexto');
    expect(normalize('a -\nb')).toBe('a -\nb');
  });
});
