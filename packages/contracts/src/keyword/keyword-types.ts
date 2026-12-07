import type { SourceTextRange } from '../parse/parse-types.js';

/** Método de extracción empleado para puntuar el término. */
export type KeywordExtractionMethod = 'tf-idf' | 'yake';

/** Aparición concreta en el texto fuente (UTF-16, semiabierto). */
export interface KeywordAppearance {
  readonly surface: string;
  readonly range: SourceTextRange;
}

/** Término relevante con puntuación normalizada en `[0, 1]`. */
export interface DocumentKeyword {
  readonly canonical: string;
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
  readonly maxKeywords?: number | undefined;
  readonly minScore?: number | undefined;
  readonly minTermLength?: number | undefined;
  readonly maxTermLength?: number | undefined;
  readonly maxNgram?: number | undefined;
  readonly minFrequency?: number | undefined;
  readonly maxCorpusDocumentFrequencyRatio?: number | undefined;
}

export interface ExtractKeywordsOptions extends KeywordFilterOptions {
  readonly method?: KeywordExtractionMethod | undefined;
  readonly language?: string | undefined;
  readonly additionalStopwords?: readonly string[] | undefined;
  readonly stopwordsByLanguage?:
    Readonly<Record<string, readonly string[]>> | undefined;
  readonly registerInCorpus?: boolean | undefined;
}

export interface ExtractKeywordsResult {
  readonly documentId: string;
  readonly language: string;
  readonly method: KeywordExtractionMethod;
  readonly keywords: readonly DocumentKeyword[];
}
