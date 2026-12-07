/**
 * Rango numérico declarado por un provider de similitud (valores mayores = más similares).
 */
export interface SimilarityScoreRange {
  readonly min: number;
  readonly max: number;
}

export interface SimilarityCandidate<T> {
  readonly id: string;
  readonly value: T;
}

export interface SimilarityScoredCandidate {
  readonly id: string;
  readonly score: number;
}

export interface JaccardSimilarityOptions {
  /**
   * `tokens`: compara conjuntos de tokens canónicos.
   * `ngrams`: compara conjuntos de n-gramas de palabras (requiere `ngramSize` ≥ 1).
   */
  readonly mode?: 'tokens' | 'ngrams' | undefined;
  readonly ngramSize?: number | undefined;
}

export interface Bm25Options {
  readonly k1?: number | undefined;
  readonly b?: number | undefined;
}
