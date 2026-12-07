import type {
  EmbeddingProvider,
  ParsedDocument,
  ProcessingContext,
} from '@knowledge-graph/contracts';
import {
  cosineSimilarity,
  resolveEmbeddingProviderLimits,
} from '@knowledge-graph/contracts';

import type { RawChunkSpan } from './assign-chunk-ids.js';
import {
  buildRecursiveChunkSpansInRange,
  type ChunkSpanOptions,
} from './chunk-spans.js';
import type { NormalizedSource } from './chunking-types.js';
import { splitNormalizedBySentences } from './parsed-separators.js';
import type { SemanticChunkingOptions } from './semantic-chunk-types.js';
import { DEFAULT_SEMANTIC_WINDOW_SENTENCES } from './semantic-chunk-types.js';

const EMBEDDING_BATCH_FALLBACK = 64;

export interface SemanticChunkSpanOptions extends ChunkSpanOptions {
  readonly embeddingProvider: EmbeddingProvider;
  readonly processingContext: ProcessingContext;
  readonly semantic: SemanticChunkingOptions;
}

interface SentenceSpan {
  readonly start: number;
  readonly end: number;
}

export async function buildSemanticChunkSpans(
  normalized: NormalizedSource,
  parsed: ParsedDocument,
  options: SemanticChunkSpanOptions,
): Promise<readonly RawChunkSpan[]> {
  const text = normalized.text;
  if (text.length === 0) {
    return [];
  }

  const sentences = splitNormalizedBySentences(text, 0, text.length);
  if (sentences.length <= 1) {
    return buildRecursiveChunkSpansInRange(
      normalized,
      parsed,
      0,
      text.length,
      options,
    );
  }

  const windowSentences = Math.max(
    1,
    options.semantic.windowSentences ?? DEFAULT_SEMANTIC_WINDOW_SENTENCES,
  );
  const windowCount = Math.max(0, sentences.length - windowSentences + 1);
  if (windowCount <= 1) {
    return finalizeSemanticSegments(
      normalized,
      parsed,
      text,
      [{ start: sentences[0]!.start, end: sentences.at(-1)!.end }],
      options,
    );
  }

  const windowTexts = sentenceWindows(text, sentences, windowSentences);
  const vectors = await embedTexts(
    windowTexts,
    options.embeddingProvider,
    options.processingContext,
  );
  const similarities = consecutiveSimilarities(vectors);
  const cutAfterSentenceIndex = breakpointsFromSimilarities(
    similarities,
    windowSentences,
    options.semantic,
  );
  const segments = segmentsFromBreakpoints(sentences, cutAfterSentenceIndex);
  return finalizeSemanticSegments(normalized, parsed, text, segments, options);
}

function sentenceWindows(
  text: string,
  sentences: readonly SentenceSpan[],
  windowSentences: number,
): readonly string[] {
  const windows: string[] = [];
  for (
    let startIndex = 0;
    startIndex <= sentences.length - windowSentences;
    startIndex += 1
  ) {
    const sliceStart = sentences[startIndex]!.start;
    const sliceEnd = sentences[startIndex + windowSentences - 1]!.end;
    windows.push(text.slice(sliceStart, sliceEnd));
  }
  return windows;
}

function consecutiveSimilarities(
  vectors: readonly (readonly number[])[],
): readonly number[] {
  const similarities: number[] = [];
  for (let index = 0; index < vectors.length - 1; index += 1) {
    similarities.push(cosineSimilarity(vectors[index]!, vectors[index + 1]!));
  }
  return similarities;
}

function breakpointsFromSimilarities(
  similarities: readonly number[],
  windowSentences: number,
  semantic: SemanticChunkingOptions,
): readonly number[] {
  if (similarities.length === 0) {
    return [];
  }

  let cutoff: number;
  switch (semantic.breakpoint.mode) {
    case 'percentile':
      cutoff = lowPercentile(similarities, semantic.breakpoint.percentile);
      break;
    case 'threshold':
      cutoff = semantic.breakpoint.threshold;
      break;
    default: {
      const _exhaustive: never = semantic.breakpoint;
      return _exhaustive;
    }
  }

  const cuts: number[] = [];
  for (let index = 0; index < similarities.length; index += 1) {
    if (similarities[index]! <= cutoff) {
      cuts.push(index + windowSentences - 1);
    }
  }
  return cuts;
}

function lowPercentile(values: readonly number[], percentile: number): number {
  const clamped = Math.min(100, Math.max(0, percentile));
  if (values.length === 1) {
    return values[0]!;
  }
  const sorted = [...values].sort((left, right) => left - right);
  const rank = Math.floor((clamped / 100) * (sorted.length - 1));
  return sorted[rank]!;
}

function segmentsFromBreakpoints(
  sentences: readonly SentenceSpan[],
  cutAfterSentenceIndices: readonly number[],
): readonly SentenceSpan[] {
  const cuts = [...new Set(cutAfterSentenceIndices)].sort((a, b) => a - b);
  const segments: SentenceSpan[] = [];
  let segmentStart = 0;
  for (const cutAfter of cuts) {
    const boundaryEnd = Math.min(cutAfter, sentences.length - 1);
    if (boundaryEnd >= segmentStart) {
      segments.push({
        start: sentences[segmentStart]!.start,
        end: sentences[boundaryEnd]!.end,
      });
    }
    segmentStart = boundaryEnd + 1;
  }
  if (segmentStart < sentences.length) {
    segments.push({
      start: sentences[segmentStart]!.start,
      end: sentences.at(-1)!.end,
    });
  }
  if (segments.length === 0) {
    return [{ start: sentences[0]!.start, end: sentences.at(-1)!.end }];
  }
  return segments;
}

function finalizeSemanticSegments(
  normalized: NormalizedSource,
  parsed: ParsedDocument,
  text: string,
  segments: readonly SentenceSpan[],
  options: SemanticChunkSpanOptions,
): readonly RawChunkSpan[] {
  const minTokens = options.semantic.minTokens ?? 0;
  const merged =
    minTokens > 0
      ? mergeSmallSegments(text, segments, minTokens, options)
      : segments;
  const output: RawChunkSpan[] = [];
  for (const segment of merged) {
    const slice = text.slice(segment.start, segment.end);
    if (slice.length === 0) {
      continue;
    }
    if (options.tokenCounter.count(slice) <= options.maxTokens) {
      output.push({
        normalizedStart: segment.start,
        normalizedEnd: segment.end,
      });
      continue;
    }
    const refined = buildRecursiveChunkSpansInRange(
      normalized,
      parsed,
      segment.start,
      segment.end,
      options,
    );
    for (const span of refined) {
      output.push(span);
    }
  }
  return output;
}

function mergeSmallSegments(
  text: string,
  segments: readonly SentenceSpan[],
  minTokens: number,
  options: SemanticChunkSpanOptions,
): readonly SentenceSpan[] {
  if (segments.length <= 1) {
    return segments;
  }
  const merged: SentenceSpan[] = [{ ...segments[0]! }];
  for (let index = 1; index < segments.length; index += 1) {
    const current = segments[index]!;
    const previous = merged.at(-1)!;
    const previousText = text.slice(previous.start, previous.end);
    const currentText = text.slice(current.start, current.end);
    const previousTokens = options.tokenCounter.count(previousText);
    const currentTokens = options.tokenCounter.count(currentText);
    const combinedTokens = options.tokenCounter.count(
      text.slice(previous.start, current.end),
    );
    if (
      (previousTokens < minTokens || currentTokens < minTokens) &&
      combinedTokens <= options.maxTokens
    ) {
      merged[merged.length - 1] = {
        start: previous.start,
        end: current.end,
      };
      continue;
    }
    merged.push({ ...current });
  }
  return merged;
}

async function embedTexts(
  texts: readonly string[],
  embeddingProvider: EmbeddingProvider,
  processingContext: ProcessingContext,
): Promise<readonly (readonly number[])[]> {
  const { maxBatchSize } = resolveEmbeddingProviderLimits(
    embeddingProvider,
    EMBEDDING_BATCH_FALLBACK,
  );
  const vectors: (readonly number[])[] = [];
  for (let offset = 0; offset < texts.length; offset += maxBatchSize) {
    const batch = texts.slice(offset, offset + maxBatchSize);
    const result = await embeddingProvider.embed(
      {
        items: batch.map((text) => ({ text, kind: 'document' as const })),
      },
      processingContext,
    );
    for (const vector of result.vectors) {
      vectors.push(vector);
    }
  }
  return vectors;
}
