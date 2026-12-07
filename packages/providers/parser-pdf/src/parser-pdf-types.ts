export interface PdfParserLimits {
  /** Páginas máximas a procesar (inclusive). */
  readonly maxPages?: number | undefined;
  /** Tamaño comprimido máximo del archivo en bytes. */
  readonly maxCompressedBytes?: number | undefined;
  /** Tamaño máximo del texto extraído en caracteres UTF-16. */
  readonly maxExtractedTextLength?: number | undefined;
  /** Tiempo máximo de procesamiento en milisegundos. */
  readonly maxProcessingMs?: number | undefined;
}

export interface PdfParserProviderOptions {
  readonly name?: string | undefined;
  readonly limits?: PdfParserLimits | undefined;
}

export interface ResolvedPdfParserLimits {
  readonly maxPages: number;
  readonly maxCompressedBytes: number;
  readonly maxExtractedTextLength: number;
  readonly maxProcessingMs: number;
}

export interface ParsePdfDocumentConfig {
  readonly limits: ResolvedPdfParserLimits;
}

export const DEFAULT_PDF_PARSER_LIMITS: ResolvedPdfParserLimits = {
  maxPages: 2_000,
  maxCompressedBytes: 52_428_800,
  maxExtractedTextLength: 20_000_000,
  maxProcessingMs: 120_000,
};
