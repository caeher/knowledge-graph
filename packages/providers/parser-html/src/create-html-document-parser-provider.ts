import {
  assertNotCancelled,
  type DocumentParserProvider,
  type ParseDocumentInput,
  type ParseDocumentOptions,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';

import { parseHtmlDocument } from './parse-html-document.js';
import type { HtmlParserProviderOptions } from './parser-html-types.js';

const PROVIDER_VERSION = '0.0.0';
const HTML_MIME_TYPES = ['text/html', 'application/xhtml+xml'] as const;
const HTML_EXTENSIONS = ['html', 'htm', 'xhtml'] as const;

function normalizeMimeType(mimeType: string | undefined): string | undefined {
  if (mimeType === undefined) {
    return undefined;
  }
  const base = mimeType.split(';', 1)[0]?.trim().toLowerCase();
  return base === '' ? undefined : base;
}

export function createHtmlDocumentParserProvider(
  options: HtmlParserProviderOptions = {},
): DocumentParserProvider {
  const providerName = options.name ?? 'html';
  const extractMainContent = options.extractMainContent ?? true;

  return {
    name: providerName,
    version: PROVIDER_VERSION,
    kind: 'parser',
    execution: 'local',
    capabilities: ['html', 'readability', 'metadata'],
    supportedMimeTypes: HTML_MIME_TYPES,
    supportedExtensions: HTML_EXTENSIONS,

    canParse(input: ParseDocumentInput): boolean {
      const mime = normalizeMimeType(input.mimeType);
      if (
        mime !== undefined &&
        (HTML_MIME_TYPES as readonly string[]).includes(mime)
      ) {
        return true;
      }
      const extension = input.fileExtension?.trim().toLowerCase();
      if (
        extension !== undefined &&
        extension !== '' &&
        (HTML_EXTENSIONS as readonly string[]).includes(
          extension.startsWith('.') ? extension.slice(1) : extension,
        )
      ) {
        return true;
      }
      const relative = input.origin?.relativePath;
      if (relative !== undefined) {
        const lower = relative.toLowerCase();
        for (const suffix of HTML_EXTENSIONS) {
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
      return parseHtmlDocument(input, { extractMainContent });
    },
  };
}
