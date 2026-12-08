import type { SourceTextRange } from '@caeher/knowledge-graph-contracts';

/** Método de extracción empleado para puntuar el término. */
export type KeywordExtractionMethod = 'tf-idf' | 'yake';

/** Aparición concreta en el texto fuente (UTF-16, semiabierto). */
export interface KeywordAppearance {
  /** Forma literal en el documento. */
  readonly surface: string;
  readonly range: SourceTextRange;
}

/** Término relevante con puntuación normalizada en `[0, 1]`. */
export interface DocumentKeyword {
  /** Forma canónica agrupando variantes ortográficas y de número. */
  readonly canonical: string;
  /** Relevancia normalizada; mayor es más relevante. */
  readonly score: number;
  readonly method: KeywordExtractionMethod;
  readonly appearances: readonly KeywordAppearance[];
}

export interface ExtractKeywordsInput {
  readonly documentId: string;
  readonly source: string;
  readonly language?: string | undefined;
}

export interface KeywordFilterOptions {
  /** Máximo de keywords devueltas por documento (siempre acotado). */
  readonly maxKeywords?: number | undefined;
  /** Puntuación normalizada mínima en `[0, 1]`. */
  readonly minScore?: number | undefined;
  /** Longitud mínima de la forma canónica (caracteres). */
  readonly minTermLength?: number | undefined;
  /** Longitud máxima de la forma canónica (caracteres). */
  readonly maxTermLength?: number | undefined;
  /** Tamaño máximo de n-grama (1 = solo unigramas). */
  readonly maxNgram?: number | undefined;
  /** Frecuencia mínima de apariciones en el documento. */
  readonly minFrequency?: number | undefined;
  /**
   * Proporción máxima de documentos del corpus en los que puede aparecer
   * un término (solo TF-IDF). Valores cercanos a 1 desactivan el filtro.
   */
  readonly maxCorpusDocumentFrequencyRatio?: number | undefined;
}

export interface ExtractKeywordsOptions extends KeywordFilterOptions {
  readonly method?: KeywordExtractionMethod | undefined;
  readonly language?: string | undefined;
  /** Stopwords adicionales por proyecto (formas canónicas). */
  readonly additionalStopwords?: readonly string[] | undefined;
  /** Stopwords adicionales por código de idioma de dos letras. */
  readonly stopwordsByLanguage?:
    Readonly<Record<string, readonly string[]>> | undefined;
  /**
   * Si es `true` y el método es TF-IDF, el documento se incorpora al corpus
   * antes de calcular puntuaciones.
   */
  readonly registerInCorpus?: boolean | undefined;
}

export interface ExtractKeywordsResult {
  readonly documentId: string;
  readonly language: string;
  readonly method: KeywordExtractionMethod;
  readonly keywords: readonly DocumentKeyword[];
}

export const DEFAULT_MAX_KEYWORDS = 32;
export const DEFAULT_MIN_SCORE = 0.05;
export const DEFAULT_MIN_TERM_LENGTH = 2;
export const DEFAULT_MAX_TERM_LENGTH = 48;
export const DEFAULT_MAX_NGRAM = 3;
export const DEFAULT_MIN_FREQUENCY = 1;
export const DEFAULT_MAX_CORPUS_DOCUMENT_FREQUENCY_RATIO = 0.85;
