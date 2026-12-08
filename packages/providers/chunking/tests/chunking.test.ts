import type { ParsedDocument } from '@caeher/knowledge-graph-contracts';
import { deriveChunkId } from '@caeher/knowledge-graph-graph-model';
import { parseMarkdownDocument } from '@caeher/knowledge-graph-provider-parser-markdown';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  chunkDocument,
  createApproximateTokenCounter,
  createChunkingProvider,
  normalizeSourceText,
} from '../src/index.js';

function isWellFormedUnicode(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0);
    if (code === undefined) {
      return false;
    }
    if (character.length === 1 && code >= 0xd800 && code <= 0xdfff) {
      return false;
    }
  }
  return true;
}

function emptyParsedDocument(sourceLength: number): ParsedDocument {
  return {
    sourceLength,
    metadata: {},
    blocks: [],
    sections: [],
    links: [],
    tags: [],
  };
}

describe('normalizeSourceText', () => {
  it('preserves mapping to recover original slices', () => {
    const source = 'Hola  mundo\r\ncon   tab';
    const normalized = normalizeSourceText({ source });
    for (let index = 0; index < normalized.text.length; index += 1) {
      const originalIndex = normalized.originalIndices[index];
      expect(originalIndex).toBeGreaterThanOrEqual(0);
      expect(originalIndex).toBeLessThan(source.length);
    }
    expect(normalized.text).toContain('Hola');
  });

  it('joins hyphenated line breaks', () => {
    const source = 'knowl-\nedge graph';
    const normalized = normalizeSourceText({ source });
    expect(normalized.text).toBe('knowledge graph');
  });
});

describe('chunkDocument', () => {
  it('maps each chunk range to exact original text', async () => {
    const source = '# Título\n\nPárrafo con emoji 🧠 y texto.';
    const { document } = parseMarkdownDocument({ content: source });
    const { chunks } = await chunkDocument(
      {
        documentId: 'doc-range',
        source,
        parsed: document,
      },
      { maxTokens: 16, strategy: 'recursive' },
    );
    expect(chunks.length).toBeGreaterThan(0);
    for (const chunk of chunks) {
      expect(source.slice(chunk.range.start, chunk.range.end)).toBe(chunk.text);
      expect(chunk.id).toBe(
        await deriveChunkId({
          documentId: 'doc-range',
          content: chunk.text,
          occurrence: chunk.occurrence,
        }),
      );
    }
  });

  it('does not split grapheme clusters for fixed chunks', async () => {
    const source = 'prefix 🧠 suffix with more words in the sentence.';
    const { document } = parseMarkdownDocument({ content: source });
    const { chunks } = await chunkDocument(
      {
        documentId: 'doc-emoji',
        source,
        parsed: document,
      },
      {
        maxTokens: 4,
        overlapTokens: 0,
        strategy: 'fixed',
        tokenCounter: createApproximateTokenCounter(1),
      },
    );
    for (const chunk of chunks) {
      expect(isWellFormedUnicode(chunk.text)).toBe(true);
    }
    const emojiChunk = chunks.find((chunk) => chunk.text.includes('🧠'));
    expect(emojiChunk).toBeDefined();
  });

  it('keeps code blocks intact when they fit in one chunk', async () => {
    const source = [
      'Texto previo.',
      '',
      '```ts',
      'const x = 1;',
      '```',
      '',
    ].join('\n');
    const { document } = parseMarkdownDocument({ content: source });
    const codeBlock = document.blocks.find(
      (block) => block.kind === 'code_block',
    );
    expect(codeBlock).toBeDefined();
    const { chunks } = await chunkDocument(
      {
        documentId: 'doc-code',
        source,
        parsed: document,
      },
      { maxTokens: 200, strategy: 'recursive' },
    );
    const covering = chunks.find(
      (chunk) =>
        chunk.range.start <= codeBlock!.range.start &&
        chunk.range.end >= codeBlock!.range.end,
    );
    expect(covering).toBeDefined();
    expect(covering!.text).toContain('const x = 1;');
  });

  it('respects max token budget per chunk', async () => {
    const tokenCounter = createApproximateTokenCounter(1);
    const source = 'word '.repeat(80);
    const { chunks } = await chunkDocument(
      {
        documentId: 'doc-tokens',
        source,
        parsed: emptyParsedDocument(source.length),
      },
      {
        maxTokens: 10,
        overlapTokens: 0,
        strategy: 'fixed',
        tokenCounter,
      },
    );
    for (const chunk of chunks) {
      expect(tokenCounter.count(chunk.text)).toBeLessThanOrEqual(10);
    }
  });
});

describe('chunking provider', () => {
  it('exposes chunking capabilities', () => {
    const provider = createChunkingProvider();
    expect(provider.kind).toBe('chunking');
    expect(provider.capabilities).toContain('recursive');
  });
});

describe('content preservation (property)', () => {
  it('covers every original character index in at least one chunk', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1, maxLength: 120 }),
        async (text) => {
          const { chunks } = await chunkDocument(
            {
              documentId: 'doc-prop',
              source: text,
              parsed: emptyParsedDocument(text.length),
            },
            {
              maxTokens: 12,
              overlapTokens: 2,
              strategy: 'fixed',
              tokenCounter: createApproximateTokenCounter(2),
            },
          );
          if (text.trim().length === 0) {
            return;
          }
          expect(chunks.length).toBeGreaterThan(0);
          const covered = new Array<boolean>(text.length).fill(false);
          for (const chunk of chunks) {
            expect(text.slice(chunk.range.start, chunk.range.end)).toBe(
              chunk.text,
            );
            for (
              let index = chunk.range.start;
              index < chunk.range.end;
              index += 1
            ) {
              covered[index] = true;
            }
          }
          for (let index = 0; index < text.length; index += 1) {
            if (!/\s/u.test(text[index]!)) {
              expect(covered[index]).toBe(true);
            }
          }
        },
      ),
      { numRuns: 40 },
    );
  });
});
