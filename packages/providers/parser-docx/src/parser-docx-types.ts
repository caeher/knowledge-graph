export interface DocxParserLimits {
  /** Tamaño máximo del archivo .docx comprimido en bytes. */
  readonly maxCompressedBytes?: number | undefined;
  /** Tamaño máximo del contenido descomprimido en bytes. */
  readonly maxUncompressedBytes?: number | undefined;
  /** Relación máxima tamaño descomprimido / comprimido (anti zip-bomb). */
  readonly maxCompressionRatio?: number | undefined;
  /** Tiempo máximo de procesamiento en milisegundos. */
  readonly maxProcessingMs?: number | undefined;
}

export interface DocxParserProviderOptions {
  readonly name?: string | undefined;
  readonly limits?: DocxParserLimits | undefined;
}

export interface ResolvedDocxParserLimits {
  readonly maxCompressedBytes: number;
  readonly maxUncompressedBytes: number;
  readonly maxCompressionRatio: number;
  readonly maxProcessingMs: number;
}

export interface ParseDocxDocumentConfig {
  readonly limits: ResolvedDocxParserLimits;
}

export const DEFAULT_DOCX_PARSER_LIMITS: ResolvedDocxParserLimits = {
  maxCompressedBytes: 52_428_800,
  maxUncompressedBytes: 268_435_456,
  maxCompressionRatio: 100,
  maxProcessingMs: 120_000,
};
