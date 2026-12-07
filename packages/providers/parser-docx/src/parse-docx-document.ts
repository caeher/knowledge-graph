import type {
  ParseDocumentInput,
  ParseDocumentResult,
  ParseWarning,
} from '@knowledge-graph/contracts';

import { buildSectionsFromHeadings } from './build-sections.js';
import { throwDocxParseError } from './docx-errors.js';
import { readDocxZipParts } from './inspect-docx-zip.js';
import { readBinaryDocumentBytes } from './latin1-bytes.js';
import { ooxmlDocumentToBlocks } from './ooxml-to-blocks.js';
import { parseCorePropertiesXml } from './parse-core-properties.js';
import { parseDocumentRelationshipsXml } from './parse-document-rels.js';
import type {
  ParseDocxDocumentConfig,
  ResolvedDocxParserLimits,
} from './parser-docx-types.js';
import { withProcessingTimeout } from './with-processing-timeout.js';

export async function parseDocxDocument(
  input: ParseDocumentInput,
  config: ParseDocxDocumentConfig,
): Promise<ParseDocumentResult> {
  const bytes = readBinaryDocumentBytes(input);
  const warnings: ParseWarning[] = [];

  const limits: ResolvedDocxParserLimits = config.limits;

  try {
    return await withProcessingTimeout(limits.maxProcessingMs, async () => {
      const parts = await readDocxZipParts(bytes, limits);
      const relationships = parseDocumentRelationshipsXml(
        parts.documentRelsXml,
      );
      const core = parseCorePropertiesXml(parts.coreXml);
      const { blocks, headings, links, sourceLength } = ooxmlDocumentToBlocks(
        parts.documentXml,
        relationships,
      );
      const sections = buildSectionsFromHeadings(headings, sourceLength);

      const title = input.title ?? core.title;

      return {
        document: {
          sourceLength,
          metadata: {
            title,
            mimeType:
              input.mimeType ??
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            encoding: input.encoding,
            frontmatter: {
              docx: {
                ...(core.creator !== undefined
                  ? { creator: core.creator }
                  : {}),
                ...(core.subject !== undefined
                  ? { subject: core.subject }
                  : {}),
                ...(core.description !== undefined
                  ? { description: core.description }
                  : {}),
                ...(core.keywords !== undefined
                  ? { keywords: core.keywords }
                  : {}),
                ...(core.created !== undefined
                  ? { created: core.created }
                  : {}),
                ...(core.modified !== undefined
                  ? { modified: core.modified }
                  : {}),
              },
            },
          },
          blocks,
          sections,
          links,
          tags: [],
        },
        warnings,
      };
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'processing_timeout') {
      throwDocxParseError(
        'processing_timeout',
        `DOCX processing exceeded maxProcessingMs (${String(config.limits.maxProcessingMs)}).`,
      );
    }
    throw error;
  }
}
