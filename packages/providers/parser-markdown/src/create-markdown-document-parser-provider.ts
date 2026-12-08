import {
  assertNotCancelled,
  type DocumentParserProvider,
  type ParseDocumentInput,
  type ParseDocumentOptions,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';

import type { MarkdownParserProviderOptions } from './parser-markdown-types.js';
import { parseMarkdownDocument } from './parse-markdown-document.js';

const PROVIDER_VERSION = '0.0.0';
const MARKDOWN_MIME_TYPES = ['text/markdown', 'text/x-markdown'] as const;
const MARKDOWN_EXTENSIONS = ['md', 'markdown', 'mdown', 'mkd'] as const;

function normalizeMimeType(mimeType: string | undefined): string | undefined {
  if (mimeType === undefined) {
    return undefined;
  }
  const base = mimeType.split(';', 1)[0]?.trim().toLowerCase();
  return base === '' ? undefined : base;
}

export function createMarkdownDocumentParserProvider(
  options: MarkdownParserProviderOptions = {},
): DocumentParserProvider {
  const providerName = options.name ?? 'markdown';

  return {
    name: providerName,
    version: PROVIDER_VERSION,
    kind: 'parser',
    execution: 'local',
    capabilities: ['markdown', 'frontmatter', 'wikilinks'],
    supportedMimeTypes: MARKDOWN_MIME_TYPES,
    supportedExtensions: MARKDOWN_EXTENSIONS,

    canParse(input: ParseDocumentInput): boolean {
      const mime = normalizeMimeType(input.mimeType);
      if (
        mime !== undefined &&
        (MARKDOWN_MIME_TYPES as readonly string[]).includes(mime)
      ) {
        return true;
      }
      const extension = input.fileExtension?.trim().toLowerCase();
      if (
        extension !== undefined &&
        extension !== '' &&
        (MARKDOWN_EXTENSIONS as readonly string[]).includes(
          extension.startsWith('.') ? extension.slice(1) : extension,
        )
      ) {
        return true;
      }
      const relative = input.origin?.relativePath;
      if (relative !== undefined) {
        const lower = relative.toLowerCase();
        for (const suffix of MARKDOWN_EXTENSIONS) {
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
      return parseMarkdownDocument(input);
    },
  };
}
