import {
  assertNotCancelled,
  type DocumentParserProvider,
  type ParseDocumentInput,
  type ParseDocumentOptions,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';

import type { PlainTextParserProviderOptions } from './parser-markdown-types.js';
import { parsePlainTextDocument } from './parse-plain-text-document.js';

const PROVIDER_VERSION = '0.0.0';
const PLAIN_MIME_TYPES = ['text/plain'] as const;
const PLAIN_EXTENSIONS = ['txt', 'text'] as const;

function normalizeMimeType(mimeType: string | undefined): string | undefined {
  if (mimeType === undefined) {
    return undefined;
  }
  const base = mimeType.split(';', 1)[0]?.trim().toLowerCase();
  return base === '' ? undefined : base;
}

export function createPlainTextDocumentParserProvider(
  options: PlainTextParserProviderOptions = {},
): DocumentParserProvider {
  const providerName = options.name ?? 'plain-text';

  return {
    name: providerName,
    version: PROVIDER_VERSION,
    kind: 'parser',
    execution: 'local',
    capabilities: ['plain-text', 'wikilinks'],
    supportedMimeTypes: PLAIN_MIME_TYPES,
    supportedExtensions: PLAIN_EXTENSIONS,

    canParse(input: ParseDocumentInput): boolean {
      const mime = normalizeMimeType(input.mimeType);
      if (
        mime !== undefined &&
        (PLAIN_MIME_TYPES as readonly string[]).includes(mime)
      ) {
        return true;
      }
      const extension = input.fileExtension?.trim().toLowerCase();
      if (
        extension !== undefined &&
        extension !== '' &&
        (PLAIN_EXTENSIONS as readonly string[]).includes(
          extension.startsWith('.') ? extension.slice(1) : extension,
        )
      ) {
        return true;
      }
      const relative = input.origin?.relativePath;
      if (relative !== undefined) {
        const lower = relative.toLowerCase();
        for (const suffix of PLAIN_EXTENSIONS) {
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
      return parsePlainTextDocument(input);
    },
  };
}
