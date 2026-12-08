import {
  assertNotCancelled,
  type DocumentParserProvider,
  type ParseDocumentInput,
  type ParseDocumentOptions,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';

import type { PdfParserProviderOptions } from './parser-pdf-types.js';
import {
  DEFAULT_PDF_PARSER_LIMITS,
  type ParsePdfDocumentConfig,
  type ResolvedPdfParserLimits,
} from './parser-pdf-types.js';
import { parsePdfDocument } from './parse-pdf-document.js';

const PROVIDER_VERSION = '0.0.0';
const PDF_MIME_TYPES = ['application/pdf'] as const;
const PDF_EXTENSIONS = ['pdf'] as const;

function normalizeMimeType(mimeType: string | undefined): string | undefined {
  if (mimeType === undefined) {
    return undefined;
  }
  const base = mimeType.split(';', 1)[0]?.trim().toLowerCase();
  return base === '' ? undefined : base;
}

function resolveLimits(
  options: PdfParserProviderOptions,
): ResolvedPdfParserLimits {
  const merged = {
    ...DEFAULT_PDF_PARSER_LIMITS,
    ...options.limits,
  };
  return {
    maxPages: merged.maxPages ?? DEFAULT_PDF_PARSER_LIMITS.maxPages,
    maxCompressedBytes:
      merged.maxCompressedBytes ?? DEFAULT_PDF_PARSER_LIMITS.maxCompressedBytes,
    maxExtractedTextLength:
      merged.maxExtractedTextLength ??
      DEFAULT_PDF_PARSER_LIMITS.maxExtractedTextLength,
    maxProcessingMs:
      merged.maxProcessingMs ?? DEFAULT_PDF_PARSER_LIMITS.maxProcessingMs,
  };
}

export function createPdfDocumentParserProvider(
  options: PdfParserProviderOptions = {},
): DocumentParserProvider {
  const providerName = options.name ?? 'pdf';
  const config: ParsePdfDocumentConfig = {
    limits: resolveLimits(options),
  };

  return {
    name: providerName,
    version: PROVIDER_VERSION,
    kind: 'parser',
    execution: 'local',
    capabilities: ['pdf', 'pagination', 'metadata'],
    supportedMimeTypes: PDF_MIME_TYPES,
    supportedExtensions: PDF_EXTENSIONS,

    canParse(input: ParseDocumentInput): boolean {
      const mime = normalizeMimeType(input.mimeType);
      if (
        mime !== undefined &&
        (PDF_MIME_TYPES as readonly string[]).includes(mime)
      ) {
        return true;
      }
      const extension = input.fileExtension?.trim().toLowerCase();
      if (
        extension !== undefined &&
        extension !== '' &&
        (PDF_EXTENSIONS as readonly string[]).includes(
          extension.startsWith('.') ? extension.slice(1) : extension,
        )
      ) {
        return true;
      }
      const relative = input.origin?.relativePath;
      if (relative !== undefined) {
        const lower = relative.toLowerCase();
        for (const suffix of PDF_EXTENSIONS) {
          if (lower.endsWith(`.${suffix}`)) {
            return true;
          }
        }
      }
      return false;
    },

    async parse(
      input,
      ctx: ProcessingContext,
      _options?: ParseDocumentOptions | undefined,
    ) {
      assertNotCancelled(ctx);
      void _options;
      return parsePdfDocument(input, config, ctx.signal);
    },
  };
}
