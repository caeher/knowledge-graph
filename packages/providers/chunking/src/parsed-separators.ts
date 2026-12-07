import type { ParsedBlock, ParsedDocument } from '@knowledge-graph/contracts';

import {
  originalToNormalizedEnd,
  originalToNormalizedStart,
} from './range-mapping.js';
import type { NormalizedSource } from './chunking-types.js';

export interface NormalizedSeparator {
  readonly start: number;
  readonly end: number;
  readonly level: 'section' | 'block' | 'paragraph';
}

export function collectNormalizedSeparators(
  parsed: ParsedDocument,
  normalized: NormalizedSource,
): readonly NormalizedSeparator[] {
  const separators: NormalizedSeparator[] = [];
  for (const section of parsed.sections) {
    const start = originalToNormalizedStart(
      section.range.start,
      normalized.originalIndices,
    );
    const end = originalToNormalizedEnd(
      section.range.end,
      normalized.originalIndices,
      normalized.text.length,
    );
    if (end > start) {
      separators.push({ start, end, level: 'section' });
    }
  }
  for (const block of parsed.blocks) {
    collectBlockSeparators(block, normalized, separators);
  }
  separators.sort((left, right) => left.start - right.start);
  return separators;
}

function collectBlockSeparators(
  block: ParsedBlock,
  normalized: NormalizedSource,
  output: NormalizedSeparator[],
): void {
  const start = originalToNormalizedStart(
    block.range.start,
    normalized.originalIndices,
  );
  const end = originalToNormalizedEnd(
    block.range.end,
    normalized.originalIndices,
    normalized.text.length,
  );
  if (end > start) {
    const level =
      block.kind === 'paragraph' || block.kind === 'heading'
        ? 'paragraph'
        : 'block';
    output.push({ start, end, level });
  }

  switch (block.kind) {
    case 'blockquote':
      for (const child of block.children) {
        collectBlockSeparators(child, normalized, output);
      }
      break;
    case 'list':
      for (const item of block.children) {
        collectBlockSeparators(item, normalized, output);
      }
      break;
    case 'list_item':
      for (const child of block.children) {
        collectBlockSeparators(child, normalized, output);
      }
      break;
    case 'table':
      for (const row of block.children) {
        collectBlockSeparators(row, normalized, output);
      }
      break;
    case 'table_row':
      for (const cell of block.children) {
        collectBlockSeparators(cell, normalized, output);
      }
      break;
    case 'code_block':
    case 'paragraph':
    case 'heading':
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

const SENTENCE_BOUNDARY = /(?<=[.!?…])(?:\s+|$)/u;
const WORD_BOUNDARY = /\s+/u;

export function splitNormalizedBySentences(
  text: string,
  start: number,
  end: number,
): readonly { readonly start: number; readonly end: number }[] {
  const slice = text.slice(start, end);
  const pieces: { readonly start: number; readonly end: number }[] = [];
  let offset = 0;
  const matches = slice.split(SENTENCE_BOUNDARY);
  for (const part of matches) {
    if (part.length === 0) {
      continue;
    }
    const pieceStart = start + offset;
    const pieceEnd = pieceStart + part.length;
    pieces.push({ start: pieceStart, end: pieceEnd });
    offset += part.length;
    while (offset < slice.length && /\s/u.test(slice[offset]!)) {
      offset += 1;
    }
  }
  if (pieces.length === 0) {
    return [{ start, end }];
  }
  return pieces;
}

export function splitNormalizedByWords(
  text: string,
  start: number,
  end: number,
): readonly { readonly start: number; readonly end: number }[] {
  const slice = text.slice(start, end);
  const pieces: { readonly start: number; readonly end: number }[] = [];
  let cursor = 0;
  while (cursor < slice.length) {
    while (cursor < slice.length && /\s/u.test(slice[cursor]!)) {
      cursor += 1;
    }
    if (cursor >= slice.length) {
      break;
    }
    let endCursor = cursor;
    while (endCursor < slice.length && !/\s/u.test(slice[endCursor]!)) {
      endCursor += 1;
    }
    pieces.push({ start: start + cursor, end: start + endCursor });
    cursor = endCursor;
  }
  if (pieces.length === 0) {
    return [{ start, end }];
  }
  return pieces;
}

export { WORD_BOUNDARY };
