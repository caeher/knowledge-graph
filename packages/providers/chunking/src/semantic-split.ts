import {
  cosineSimilarity,
  KnowledgeGraphProviderError,
  KnowledgeGraphValidationError,
  resolveEmbeddingProviderLimits,
  type EmbeddingProvider,
  type ProcessingContext,
  type SourceTextRange,
} from '@caeher/knowledge-graph-contracts';

import {
  DEFAULT_SEMANTIC_WINDOW_SENTENCES,
  type SemanticBreakpointStrategy,
  type SemanticChunkingOptions,
} from './semantic-chunk-types.js';
import type { TextSplitter } from './text-splitter.js';

const EMBEDDING_BATCH_FALLBACK = 64;

export interface SemanticSplitOptions {
  readonly maxTokens: number;
  readonly embeddingProvider: EmbeddingProvider;
  readonly processingContext: ProcessingContext;
  readonly semantic: SemanticChunkingOptions;
}

/**
 * Corta donde cambia el tema: compara la ventana de oraciones que termina en cada límite
 * con la que empieza en él. Un tema mayor que el máximo se divide de forma recursiva.
 */
export async function splitSemantically(
  text: string,
  splitter: TextSplitter,
  options: SemanticSplitOptions,
): Promise<readonly SourceTextRange[]> {
  const sentences = splitter.sentences();
  if (sentences.length <= 1) {
    return splitter.recursive();
  }
  const similarities = await boundarySimilarities(
    text,
    splitter,
    sentences,
    options,
  );
  const isCut = breakpointTest(similarities, options.semantic.breakpoint);

  const topics: SourceTextRange[] = [];
  let start = 0;
  sentences.forEach((sentence, index) => {
    const last = index === sentences.length - 1;
    if (last || isCut(similarities[index]!)) {
      topics.push({ start, end: last ? text.length : sentence.end });
      start = sentence.end;
    }
  });

  return mergeSmallTopics(splitter, topics, options).flatMap((topic) =>
    splitter.recursive(topic.start, topic.end),
  );
}

/** `similarities[i]` compara ambos lados del límite entre las oraciones `i` e `i + 1`. */
async function boundarySimilarities(
  text: string,
  splitter: TextSplitter,
  sentences: readonly SourceTextRange[],
  options: SemanticSplitOptions,
): Promise<readonly number[]> {
  const size =
    options.semantic.windowSentences ?? DEFAULT_SEMANTIC_WINDOW_SENTENCES;
  if (!Number.isInteger(size) || size < 1) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'semantic.windowSentences',
        reason: 'Expected a positive integer.',
      },
    ]);
  }
  // Las ventanas de distintos límites coinciden a menudo: cada una se calcula una vez.
  const windows = new Map<string, { index: number; text: string }>();
  const windowIndex = (first: number, last: number): number => {
    const key = `${String(first)}:${String(last)}`;
    let window = windows.get(key);
    if (window === undefined) {
      const range = splitter.trim(
        sentences[first]!.start,
        sentences[last]!.end,
      );
      window = {
        index: windows.size,
        text: text.slice(range.start, range.end),
      };
      windows.set(key, window);
    }
    return window.index;
  };
  const pairs = sentences
    .slice(1)
    .map((_, index) => [
      windowIndex(Math.max(0, index + 1 - size), index),
      windowIndex(index + 1, Math.min(sentences.length - 1, index + size)),
    ]);
  const vectors = await embedTexts(
    [...windows.values()].map((window) => window.text),
    options,
  );
  return pairs.map(([left, right]) =>
    cosineSimilarity(vectors[left!]!, vectors[right!]!),
  );
}

function breakpointTest(
  similarities: readonly number[],
  breakpoint: SemanticBreakpointStrategy,
): (similarity: number) => boolean {
  if (breakpoint.mode === 'threshold') {
    return (similarity) => similarity < breakpoint.threshold;
  }
  const { percentile } = breakpoint;
  if (!(percentile >= 0 && percentile <= 100)) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'semantic.breakpoint.percentile',
        reason: 'Expected a number between 0 and 100.',
      },
    ]);
  }
  const sorted = [...similarities].sort((left, right) => left - right);
  const cutoff = sorted[Math.floor((percentile / 100) * (sorted.length - 1))]!;
  // Si todos los límites se parecen por igual, no hay ningún cambio de tema.
  const uniform = sorted.length > 1 && sorted.at(-1)! - sorted[0]! < 1e-9;
  return (similarity) => !uniform && similarity <= cutoff;
}

function mergeSmallTopics(
  splitter: TextSplitter,
  topics: readonly SourceTextRange[],
  options: SemanticSplitOptions,
): readonly SourceTextRange[] {
  const minTokens = options.semantic.minTokens ?? 0;
  const merged: SourceTextRange[] = [];
  for (const topic of topics) {
    const previous = merged.at(-1);
    if (
      previous !== undefined &&
      (splitter.count(previous.start, previous.end) < minTokens ||
        splitter.count(topic.start, topic.end) < minTokens) &&
      splitter.fits(previous.start, topic.end)
    ) {
      merged[merged.length - 1] = { start: previous.start, end: topic.end };
    } else {
      merged.push(topic);
    }
  }
  return merged;
}

async function embedTexts(
  texts: readonly string[],
  { embeddingProvider, processingContext }: SemanticSplitOptions,
): Promise<readonly (readonly number[])[]> {
  const { maxBatchSize } = resolveEmbeddingProviderLimits(
    embeddingProvider,
    EMBEDDING_BATCH_FALLBACK,
  );
  const vectors: (readonly number[])[] = [];
  for (let offset = 0; offset < texts.length; offset += maxBatchSize) {
    const batch = texts.slice(offset, offset + maxBatchSize);
    const result = await embeddingProvider.embed(
      { items: batch.map((text) => ({ text, kind: 'document' as const })) },
      processingContext,
    );
    if (result.vectors.length !== batch.length) {
      throw new KnowledgeGraphProviderError(
        'Embedding provider returned an unexpected number of vectors.',
        {
          context: { expected: batch.length, received: result.vectors.length },
        },
      );
    }
    vectors.push(...result.vectors);
  }
  return vectors;
}
