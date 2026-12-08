import {
  assertNotCancelled,
  type DocumentParserProvider,
  type ParseDocumentInput,
  type ParseDocumentOptions,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';

import type { DocxParserProviderOptions } from './parser-docx-types.js';
import {
  DEFAULT_DOCX_PARSER_LIMITS,
  type ParseDocxDocumentConfig,
  type ResolvedDocxParserLimits,
} from './parser-docx-types.js';
import { parseDocxDocument } from './parse-docx-document.js';

const PROVIDER_VERSION = '0.0.0';
const DOCX_MIME_TYPES = [
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
] as const;
const DOCX_EXTENSIONS = ['docx'] as const;

function normalizeMimeType(mimeType: string | undefined): string | undefined {
  if (mimeType === undefined) {
    return undefined;
  }
  const base = mimeType.split(';', 1)[0]?.trim().toLowerCase();
  return base === '' ? undefined : base;
}

function resolveLimits(
  options: DocxParserProviderOptions,
): ResolvedDocxParserLimits {
  const merged = {
    ...DEFAULT_DOCX_PARSER_LIMITS,
    ...options.limits,
  };
  return {
    maxCompressedBytes:
      merged.maxCompressedBytes ??
      DEFAULT_DOCX_PARSER_LIMITS.maxCompressedBytes,
    maxUncompressedBytes:
      merged.maxUncompressedBytes ??
      DEFAULT_DOCX_PARSER_LIMITS.maxUncompressedBytes,
    maxCompressionRatio:
      merged.maxCompressionRatio ??
      DEFAULT_DOCX_PARSER_LIMITS.maxCompressionRatio,
    maxProcessingMs:
      merged.maxProcessingMs ?? DEFAULT_DOCX_PARSER_LIMITS.maxProcessingMs,
  };
}

export function createDocxDocumentParserProvider(
  options: DocxParserProviderOptions = {},
): DocumentParserProvider {
  const providerName = options.name ?? 'docx';
  const config: ParseDocxDocumentConfig = {
    limits: resolveLimits(options),
  };

  return {
    name: providerName,
    version: PROVIDER_VERSION,
    kind: 'parser',
    execution: 'local',
    capabilities: ['docx', 'metadata'],
    supportedMimeTypes: DOCX_MIME_TYPES,
    supportedExtensions: DOCX_EXTENSIONS,

    canParse(input: ParseDocumentInput): boolean {
      const mime = normalizeMimeType(input.mimeType);
      if (
        mime !== undefined &&
        (DOCX_MIME_TYPES as readonly string[]).includes(mime)
      ) {
        return true;
      }
      const extension = input.fileExtension?.trim().toLowerCase();
      if (
        extension !== undefined &&
        extension !== '' &&
        (DOCX_EXTENSIONS as readonly string[]).includes(
          extension.startsWith('.') ? extension.slice(1) : extension,
        )
      ) {
        return true;
      }
      const relative = input.origin?.relativePath;
      if (relative !== undefined) {
        const lower = relative.toLowerCase();
        for (const suffix of DOCX_EXTENSIONS) {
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
      return parseDocxDocument(input, config, ctx.signal);
    },
  };
}
