import type {
  ParsedBlock,
  ParsedDocument,
  SourceTextRange,
} from '@knowledge-graph/contracts';

import {
  originalToNormalizedEnd,
  originalToNormalizedStart,
} from './range-mapping.js';
import type { NormalizedSource } from './chunking-types.js';

export interface NormalizedRange {
  readonly start: number;
  readonly end: number;
  readonly kind: 'code_block' | 'table';
}

export function collectAtomicNormalizedRanges(
  parsed: ParsedDocument,
  normalized: NormalizedSource,
): readonly NormalizedRange[] {
  const ranges: NormalizedRange[] = [];
  for (const block of parsed.blocks) {
    collectAtomicFromBlock(block, normalized, ranges);
  }
  ranges.sort((left, right) => left.start - right.start);
  return ranges;
}

function collectAtomicFromBlock(
  block: ParsedBlock,
  normalized: NormalizedSource,
  output: NormalizedRange[],
): void {
  switch (block.kind) {
    case 'code_block':
    case 'table':
      output.push(mapBlockToNormalized(block.range, normalized, block.kind));
      if (block.kind === 'table') {
        for (const row of block.children) {
          for (const cell of row.children) {
            collectAtomicFromBlock(cell, normalized, output);
          }
        }
      }
      break;
    case 'blockquote':
      for (const child of block.children) {
        collectAtomicFromBlock(child, normalized, output);
      }
      break;
    case 'list':
      for (const item of block.children) {
        collectAtomicFromBlock(item, normalized, output);
      }
      break;
    case 'list_item':
      for (const child of block.children) {
        collectAtomicFromBlock(child, normalized, output);
      }
      break;
    case 'paragraph':
    case 'heading':
    case 'table_row':
    case 'table_cell':
    case 'thematic_break':
    case 'html':
      break;
    default: {
      const _exhaustive: never = block;
      return _exhaustive;
    }
  }
}

function mapBlockToNormalized(
  range: SourceTextRange,
  normalized: NormalizedSource,
  kind: 'code_block' | 'table',
): NormalizedRange {
  const start = originalToNormalizedStart(
    range.start,
    normalized.originalIndices,
  );
  const end = originalToNormalizedEnd(
    range.end,
    normalized.originalIndices,
    normalized.text.length,
  );
  return { start, end, kind };
}

/**
 * Si un bloque atómico cruza el límite propuesto y cabe entero en el máximo,
 * expande el extremo; si no cabe, acorta antes del bloque.
 */
export function adjustSpanForAtomicBlocks(
  text: string,
  start: number,
  end: number,
  atomics: readonly NormalizedRange[],
  maxTokens: number,
  tokenCounter: (value: string) => number,
): { readonly start: number; readonly end: number } {
  for (const atomic of atomics) {
    if (atomic.end <= start || atomic.start >= end) {
      continue;
    }
    const atomicText = text.slice(atomic.start, atomic.end);
    const atomicTokens = tokenCounter(atomicText);
    if (
      atomicTokens <= maxTokens &&
      atomic.start >= start &&
      atomic.end <= end
    ) {
      continue;
    }
    if (atomicTokens <= maxTokens) {
      const expandedEnd = Math.max(end, atomic.end);
      const expandedStart = Math.min(start, atomic.start);
      const expandedText = text.slice(expandedStart, expandedEnd);
      if (tokenCounter(expandedText) <= maxTokens) {
        return { start: expandedStart, end: expandedEnd };
      }
    }
    if (atomic.start > start) {
      return { start, end: Math.min(end, atomic.start) };
    }
    if (atomic.start <= start && atomic.end > end) {
      return { start, end };
    }
  }
  return { start, end };
}
