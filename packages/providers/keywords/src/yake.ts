import { canonicalizeTerm } from './canonicalize-term.js';
import { resolveStopwords } from './stopwords.js';
import { tokenizeSource } from './tokenize-source.js';

const SENTENCE_SPLIT = /(?<=[.!?…])\s+|\n+/u;

interface YakeWordStats {
  casing: number;
  frequency: number;
  positions: number[];
  leftContexts: Map<string, number>;
  rightContexts: Map<string, number>;
}

/**
 * Extracción YAKE (documento individual). Devuelve relevancia bruta (mayor = mejor).
 */
export function scoreTermsWithYake(
  source: string,
  language: string,
  maxNgram: number,
  additionalStopwords: readonly string[] = [],
): Map<string, number> {
  const stopwords = resolveStopwords(language, additionalStopwords);
  const sentences = source
    .split(SENTENCE_SPLIT)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  const sentenceCount = Math.max(1, sentences.length);

  const stats = new Map<string, YakeWordStats>();

  for (const sentence of sentences) {
    const tokens = tokenizeSource(sentence, language).filter(
      (token) => token.canonical.length > 0 && !stopwords.has(token.canonical),
    );
    for (let index = 0; index < tokens.length; index += 1) {
      const token = tokens[index];
      if (token === undefined) {
        continue;
      }
      const current =
        stats.get(token.canonical) ??
        ({
          casing: 0,
          frequency: 0,
          positions: [],
          leftContexts: new Map<string, number>(),
          rightContexts: new Map<string, number>(),
        } satisfies YakeWordStats);
      current.frequency += 1;
      if (token.surface !== token.canonical && /[A-Z]/.test(token.surface)) {
        current.casing += 1;
      }
      const relativePosition = sentence.length > 0 ? index / tokens.length : 0;
      current.positions.push(relativePosition);
      const left = tokens[index - 1];
      if (left !== undefined) {
        current.leftContexts.set(
          left.canonical,
          (current.leftContexts.get(left.canonical) ?? 0) + 1,
        );
      }
      const right = tokens[index + 1];
      if (right !== undefined) {
        current.rightContexts.set(
          right.canonical,
          (current.rightContexts.get(right.canonical) ?? 0) + 1,
        );
      }
      stats.set(token.canonical, current);
    }
  }

  const wordScores = new Map<string, number>();
  for (const [word, wordStats] of stats) {
    const tf = wordStats.frequency;
    const avgPosition =
      wordStats.positions.reduce((sum, value) => sum + value, 0) /
      Math.max(1, wordStats.positions.length);
    const dispersion =
      wordStats.positions.length > 0
        ? new Set(wordStats.positions.map((value) => Math.floor(value * 10)))
            .size / sentenceCount
        : 0;
    const casingRatio = wordStats.casing / Math.max(1, wordStats.frequency);
    const leftEntropy = contextEntropy(wordStats.leftContexts);
    const rightEntropy = contextEntropy(wordStats.rightContexts);
    const relatedness = 1 + leftEntropy + rightEntropy;
    const yakeScore =
      (relatedness * tf) /
      (tf + relatedness / tf + casingRatio + avgPosition + dispersion + 1);
    const relevance = 1 / (1 + yakeScore);
    wordScores.set(word, relevance);
  }

  const cappedNgram = Math.max(1, maxNgram);
  const phraseScores = new Map<string, number>();
  if (cappedNgram >= 2) {
    for (const sentence of sentences) {
      const tokens = tokenizeSource(sentence, language).filter(
        (token) =>
          token.canonical.length > 0 && !stopwords.has(token.canonical),
      );
      for (let index = 0; index < tokens.length; index += 1) {
        const parts: string[] = [];
        for (
          let size = 1;
          size <= cappedNgram && index + size <= tokens.length;
          size += 1
        ) {
          const token = tokens[index + size - 1];
          if (token === undefined) {
            break;
          }
          parts.push(token.canonical);
          if (size < 2) {
            continue;
          }
          const phrase = parts.join(' ');
          if (phrase.split(' ').some((part) => stopwords.has(part))) {
            continue;
          }
          let aggregate = 0;
          for (const part of parts) {
            aggregate += wordScores.get(part) ?? 0;
          }
          const candidateScore = aggregate / parts.length;
          const current = phraseScores.get(phrase) ?? 0;
          if (candidateScore > current) {
            phraseScores.set(phrase, candidateScore);
          }
        }
      }
    }
  }

  for (const [phrase, score] of phraseScores) {
    const current = wordScores.get(phrase) ?? 0;
    if (score > current) {
      wordScores.set(phrase, score);
    }
  }

  return wordScores;
}

function contextEntropy(contexts: ReadonlyMap<string, number>): number {
  const total = [...contexts.values()].reduce((sum, value) => sum + value, 0);
  if (total === 0) {
    return 0;
  }
  let entropy = 0;
  for (const count of contexts.values()) {
    const probability = count / total;
    entropy -= probability * Math.log(probability);
  }
  return entropy;
}

export function canonicalPhrase(value: string, language: string): string {
  return canonicalizeTerm(value, language);
}
