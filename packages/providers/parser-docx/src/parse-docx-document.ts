import {
  ExtractedDocumentBuilder,
  KnowledgeGraphError,
  type ParseDocumentInput,
  type ParseDocumentResult,
} from '@caeher/knowledge-graph-contracts';

import { throwDocxParseError } from './docx-errors.js';
import { readDocxZipParts } from './inspect-docx-zip.js';
import { latin1StringToBytes } from './latin1-bytes.js';
import { OoxmlConverter } from './ooxml-to-blocks.js';
import { ParagraphStyles } from './paragraph-styles.js';
import { parseCorePropertiesXml } from './parse-core-properties.js';
import { parseDocumentRelationshipsXml } from './parse-document-rels.js';
import type { ParseDocxDocumentConfig } from './parser-docx-types.js';
import {
  ProcessingTimeoutError,
  withProcessingTimeout,
} from './with-processing-timeout.js';
import { find, parseXml } from './xml.js';

export async function parseDocxDocument(
  input: ParseDocumentInput,
  { limits }: ParseDocxDocumentConfig,
  signal: AbortSignal,
): Promise<ParseDocumentResult> {
  const bytes = latin1StringToBytes(input.content);
  try {
    return await withProcessingTimeout(
      limits.maxProcessingMs,
      signal,
      async (operationSignal) => {
        const parts = await readDocxZipParts(bytes, limits, operationSignal);
        const body = find(
          parseXml(parts.documentXml, 'word/document.xml'),
          'document',
          'body',
        );
        if (body === undefined) {
          throwDocxParseError('corrupt', 'DOCX document has no body.');
        }
        const builder = new ExtractedDocumentBuilder();
        const blocks = new OoxmlConverter(
          builder,
          new ParagraphStyles(parts.stylesXml, parts.numberingXml),
          parseDocumentRelationshipsXml(parts.relsXml),
        ).convert(body);
        if (blocks.length === 0) {
          throwDocxParseError('no_text', 'DOCX contains no extractable text.');
        }

        const { title, ...properties } = parseCorePropertiesXml(parts.coreXml);
        return {
          document: {
            ...builder.finish(),
            metadata: {
              title: input.title ?? title,
              mimeType:
                input.mimeType ??
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              encoding: input.encoding,
              frontmatter: { docx: properties },
            },
            blocks,
            tags: [],
          },
          warnings: [],
        };
      },
    );
  } catch (error) {
    if (error instanceof ProcessingTimeoutError) {
      throwDocxParseError(
        'processing_timeout',
        `DOCX processing exceeded maxProcessingMs (${String(limits.maxProcessingMs)}).`,
      );
    }
    if (error instanceof KnowledgeGraphError) {
      throw error;
    }
    // El resto procede de datos que no se pueden descomprimir o interpretar.
    throwDocxParseError('corrupt', 'DOCX contents could not be read.');
  }
}
