import type { SourceToken } from './tokenize-source.js';

interface WordStats {
  frequency: number;
  acronyms: number;
  capitalized: number;
  readonly sentences: Set<number>;
  readonly left: Map<string, number>;
  readonly right: Map<string, number>;
}

function increment(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function median(sorted: readonly number[]): number {
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1
    ? sorted[middle]!
    : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/** Proporción de palabras vecinas distintas; las stopwords rondan el 1. */
function dispersion(neighbors: ReadonlyMap<string, number>): number {
  let total = 0;
  for (const count of neighbors.values()) {
    total += count;
  }
  return total === 0 ? 0 : neighbors.size / total;
}

function collectStats(tokens: readonly SourceToken[]): Map<string, WordStats> {
  const stats = new Map<string, WordStats>();
  tokens.forEach((token, index) => {
    let word = stats.get(token.canonical);
    if (word === undefined) {
      word = {
        frequency: 0,
        acronyms: 0,
        capitalized: 0,
        sentences: new Set(),
        left: new Map(),
        right: new Map(),
      };
      stats.set(token.canonical, word);
    }
    word.frequency += 1;
    word.sentences.add(token.sentence);
    const previous = tokens[index - 1];
    const next = tokens[index + 1];
    if (/^\p{Lu}[\p{Lu}\p{N}]+$/u.test(token.surface)) {
      word.acronyms += 1;
    } else if (
      /^\p{Lu}/u.test(token.surface) &&
      previous?.sentence === token.sentence
    ) {
      // La mayúscula inicial de oración no aporta información.
      word.capitalized += 1;
    }
    if (previous?.phrase === token.phrase) {
      increment(word.left, previous.canonical);
    }
    if (next?.phrase === token.phrase) {
      increment(word.right, next.canonical);
    }
  });
  return stats;
}

/** Puntuación de YAKE por palabra; cuanto menor, más relevante. */
function scoreWords(
  stats: ReadonlyMap<string, WordStats>,
  stopwords: ReadonlySet<string>,
  sentenceCount: number,
): Map<string, number> {
  const frequencies = [...stats]
    .filter(([word]) => !stopwords.has(word))
    .map(([, word]) => word.frequency);
  const mean =
    frequencies.reduce((sum, value) => sum + value, 0) /
    Math.max(1, frequencies.length);
  const deviation = Math.sqrt(
    frequencies.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
      Math.max(1, frequencies.length),
  );
  let maxFrequency = 1;
  for (const { frequency } of stats.values()) {
    maxFrequency = Math.max(maxFrequency, frequency);
  }

  const scores = new Map<string, number>();
  for (const [word, item] of stats) {
    if (stopwords.has(word)) {
      continue;
    }
    const casing =
      Math.max(item.acronyms, item.capitalized) /
      (1 + Math.log(item.frequency));
    const position = Math.log(
      Math.log(3 + median([...item.sentences].sort((a, b) => a - b))),
    );
    const frequency = item.frequency / (mean + deviation);
    const relatedness =
      1 +
      (dispersion(item.left) + dispersion(item.right)) *
        (item.frequency / maxFrequency);
    const spread = item.sentences.size / sentenceCount;
    scores.set(
      word,
      (relatedness * position) /
        (casing + frequency / relatedness + spread / relatedness),
    );
  }
  return scores;
}

/**
 * Extracción YAKE (Campos et al., 2020) de los `candidates`, dados con su frecuencia.
 * Devuelve relevancia en `(0, 1)`: mayor es mejor y 0,5 corresponde al término mediano.
 */
export function scoreTermsWithYake(
  tokens: readonly SourceToken[],
  candidates: ReadonlyMap<string, number>,
  stopwords: ReadonlySet<string>,
): Map<string, number> {
  const stats = collectStats(tokens);
  const words = scoreWords(
    stats,
    stopwords,
    (tokens.at(-1)?.sentence ?? 0) + 1,
  );

  const scores = new Map<string, number>();
  for (const [term, frequency] of candidates) {
    const parts = term.split(' ');
    let product = 1;
    let sum = 0;
    parts.forEach((part, index) => {
      const score = words.get(part);
      if (score !== undefined) {
        product *= score;
        sum += score;
        return;
      }
      // Stopword interior: cuenta menos cuanto más fija es la expresión.
      const before = parts[index - 1]!;
      const after = parts[index + 1]!;
      const item = stats.get(part)!;
      const cohesion =
        ((item.left.get(before) ?? 0) / stats.get(before)!.frequency) *
        ((item.right.get(after) ?? 0) / stats.get(after)!.frequency);
      product *= 2 - cohesion;
      sum -= 1 - cohesion;
    });
    // La corrección por stopwords puede anular el denominador.
    scores.set(term, product / (frequency * Math.max(0.1, 1 + sum)));
  }

  const sorted = [...scores.values()].sort((left, right) => left - right);
  const pivot = sorted.length === 0 ? 1 : Math.max(median(sorted), 1e-12);
  return new Map(
    Array.from(scores, ([term, score]) => [term, 1 / (1 + score / pivot)]),
  );
}
