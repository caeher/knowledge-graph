import type { ParsedDocument } from '@knowledge-graph/contracts';

import {
  adjustSpanForAtomicBlocks,
  collectAtomicNormalizedRanges,
} from './atomic-blocks.js';
import type { NormalizedSource } from './chunking-types.js';
import type { RawChunkSpan } from './assign-chunk-ids.js';
import {
  alignEndToGraphemeBoundary,
  alignStartToGraphemeBoundary,
  graphemeBoundaries,
} from './grapheme.js';
import {
  collectNormalizedSeparators,
  splitNormalizedBySentences,
  splitNormalizedByWords,
  type NormalizedSeparator,
} from './parsed-separators.js';
import type { TokenCounter } from './token-counter.js';

export interface ChunkSpanOptions {
  readonly maxTokens: number;
  readonly overlapTokens: number;
  readonly tokenCounter: TokenCounter;
}

export function buildFixedChunkSpans(
  normalized: NormalizedSource,
  parsed: ParsedDocument,
  options: ChunkSpanOptions,
): readonly RawChunkSpan[] {
  const atomics = collectAtomicNormalizedRanges(parsed, normalized);
  const spans: RawChunkSpan[] = [];
  const text = normalized.text;
  if (text.length === 0) {
    return spans;
  }

  let cursor = 0;
  while (cursor < text.length) {
    const start = alignStartToGraphemeBoundary(text, cursor);
    if (start >= text.length) {
      break;
    }
    let end = findTokenLimitedEnd(
      text,
      start,
      text.length,
      options.maxTokens,
      options.tokenCounter,
    );
    end = alignEndToGraphemeBoundary(text, start, end);
    if (end <= start) {
      const boundaries = graphemeBoundaries(text.slice(start));
      end = start + (boundaries[1] ?? 1);
    }
    const adjusted = adjustSpanForAtomicBlocks(
      text,
      start,
      end,
      atomics,
      options.maxTokens,
      (value) => options.tokenCounter.count(value),
    );
    spans.push({
      normalizedStart: adjusted.start,
      normalizedEnd: adjusted.end,
    });
    if (adjusted.end >= text.length) {
      break;
    }
    cursor = findOverlapStart(
      text,
      adjusted.start,
      adjusted.end,
      options.overlapTokens,
      options.tokenCounter,
    );
    if (cursor <= adjusted.start) {
      cursor = adjusted.end;
    }
  }
  return spans;
}

export function buildRecursiveChunkSpans(
  normalized: NormalizedSource,
  parsed: ParsedDocument,
  options: ChunkSpanOptions,
): readonly RawChunkSpan[] {
  return buildRecursiveChunkSpansInRange(
    normalized,
    parsed,
    0,
    normalized.text.length,
    options,
  );
}

export function buildRecursiveChunkSpansInRange(
  normalized: NormalizedSource,
  parsed: ParsedDocument,
  rangeStart: number,
  rangeEnd: number,
  options: ChunkSpanOptions,
): readonly RawChunkSpan[] {
  const atomics = collectAtomicNormalizedRanges(parsed, normalized);
  const separators = collectNormalizedSeparators(parsed, normalized);
  const spans: RawChunkSpan[] = [];
  const text = normalized.text;
  if (rangeEnd <= rangeStart || text.length === 0) {
    return spans;
  }
  collectRecursivePieces(
    text,
    rangeStart,
    rangeEnd,
    separators,
    atomics,
    options,
    spans,
  );
  return spans;
}

function collectRecursivePieces(
  text: string,
  start: number,
  end: number,
  separators: readonly NormalizedSeparator[],
  atomics: ReturnType<typeof collectAtomicNormalizedRanges>,
  options: ChunkSpanOptions,
  output: RawChunkSpan[],
): void {
  const slice = text.slice(start, end);
  if (slice.length === 0) {
    return;
  }
  if (options.tokenCounter.count(slice) <= options.maxTokens) {
    const adjusted = adjustSpanForAtomicBlocks(
      text,
      start,
      end,
      atomics,
      options.maxTokens,
      (value) => options.tokenCounter.count(value),
    );
    output.push({
      normalizedStart: adjusted.start,
      normalizedEnd: adjusted.end,
    });
    return;
  }

  const sectionParts = splitBySeparatorLevel(separators, start, end, 'section');
  if (sectionParts.length > 1) {
    for (const part of sectionParts) {
      collectRecursivePieces(
        text,
        part.start,
        part.end,
        separators,
        atomics,
        options,
        output,
      );
    }
    return;
  }

  const blockParts = splitBySeparatorLevel(separators, start, end, 'block');
  if (blockParts.length > 1) {
    for (const part of blockParts) {
      collectRecursivePieces(
        text,
        part.start,
        part.end,
        separators,
        atomics,
        options,
        output,
      );
    }
    return;
  }

  const paragraphParts = splitBySeparatorLevel(
    separators,
    start,
    end,
    'paragraph',
  );
  if (paragraphParts.length > 1) {
    for (const part of paragraphParts) {
      collectRecursivePieces(
        text,
        part.start,
        part.end,
        separators,
        atomics,
        options,
        output,
      );
    }
    return;
  }

  const sentences = splitNormalizedBySentences(text, start, end);
  if (sentences.length > 1) {
    for (const sentence of sentences) {
      collectRecursivePieces(
        text,
        sentence.start,
        sentence.end,
        separators,
        atomics,
        options,
        output,
      );
    }
    return;
  }

  const words = splitNormalizedByWords(text, start, end);
  if (words.length > 1) {
    for (const word of words) {
      collectRecursivePieces(
        text,
        word.start,
        word.end,
        separators,
        atomics,
        options,
        output,
      );
    }
    return;
  }

  let cursor = start;
  while (cursor < end) {
    const pieceStart = alignStartToGraphemeBoundary(text, cursor);
    let pieceEnd = findTokenLimitedEnd(
      text,
      pieceStart,
      end,
      options.maxTokens,
      options.tokenCounter,
    );
    pieceEnd = alignEndToGraphemeBoundary(text, pieceStart, pieceEnd);
    if (pieceEnd <= pieceStart) {
      const boundaries = graphemeBoundaries(text.slice(pieceStart));
      pieceEnd = pieceStart + (boundaries[1] ?? 1);
    }
    const adjusted = adjustSpanForAtomicBlocks(
      text,
      pieceStart,
      pieceEnd,
      atomics,
      options.maxTokens,
      (value) => options.tokenCounter.count(value),
    );
    output.push({
      normalizedStart: adjusted.start,
      normalizedEnd: adjusted.end,
    });
    cursor = adjusted.end;
  }
}

function splitBySeparatorLevel(
  separators: readonly NormalizedSeparator[],
  start: number,
  end: number,
  level: NormalizedSeparator['level'],
): readonly { readonly start: number; readonly end: number }[] {
  const parts = separators.filter(
    (separator) =>
      separator.level === level &&
      separator.start >= start &&
      separator.end <= end,
  );
  if (parts.length <= 1) {
    return [{ start, end }];
  }
  const unique: { readonly start: number; readonly end: number }[] = [];
  let cursor = start;
  for (const part of parts) {
    if (part.start > cursor) {
      unique.push({ start: cursor, end: part.start });
    }
    unique.push({ start: part.start, end: part.end });
    cursor = part.end;
  }
  if (cursor < end) {
    unique.push({ start: cursor, end });
  }
  const merged = unique.filter((part) => part.end > part.start);
  if (merged.length <= 1) {
    return [{ start, end }];
  }
  return merged;
}

function findTokenLimitedEnd(
  text: string,
  start: number,
  maxEnd: number,
  maxTokens: number,
  tokenCounter: TokenCounter,
): number {
  let low = start + 1;
  let high = maxEnd;
  let best = start;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    if (tokenCounter.count(text.slice(start, mid)) <= maxTokens) {
      best = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return best > start ? best : Math.min(maxEnd, start + 1);
}

function findOverlapStart(
  text: string,
  chunkStart: number,
  chunkEnd: number,
  overlapTokens: number,
  tokenCounter: TokenCounter,
): number {
  if (overlapTokens <= 0) {
    return chunkEnd;
  }
  let cursor = chunkEnd;
  while (cursor > chunkStart) {
    if (tokenCounter.count(text.slice(cursor, chunkEnd)) >= overlapTokens) {
      return alignStartToGraphemeBoundary(text, cursor);
    }
    cursor -= 1;
  }
  return chunkEnd;
}
