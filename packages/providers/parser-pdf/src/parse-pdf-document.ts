import {
  ExtractedDocumentBuilder,
  type ParseDocumentInput,
  type ParseDocumentResult,
  type ParsedBlock,
} from '@caeher/knowledge-graph-contracts';
import {
  getDocument,
  PasswordResponses,
} from 'pdfjs-dist/legacy/build/pdf.mjs';

import {
  blockProvenanceToFrontmatter,
  type BlockProvenanceMap,
} from './block-provenance.js';
import { paragraphsFromTextContent } from './extract-page-text.js';
import { latin1StringToBytes } from './latin1-bytes.js';
import type { ParsePdfDocumentConfig } from './parser-pdf-types.js';
import { throwPdfParseError } from './pdf-errors.js';
import { readOutline } from './read-outline.js';
import {
  ProcessingTimeoutError,
  withProcessingTimeout,
} from './with-processing-timeout.js';

export async function parsePdfDocument(
  input: ParseDocumentInput,
  config: ParsePdfDocumentConfig,
  signal: AbortSignal,
): Promise<ParseDocumentResult> {
  const { limits } = config;
  const bytes = latin1StringToBytes(input.content);
  if (bytes.byteLength > limits.maxCompressedBytes) {
    throwPdfParseError(
      'max_compressed_bytes_exceeded',
      `PDF size ${String(bytes.byteLength)} exceeds maxCompressedBytes (${String(limits.maxCompressedBytes)}).`,
    );
  }

  try {
    return await withProcessingTimeout(
      limits.maxProcessingMs,
      signal,
      (operationSignal) => extractPdf(input, bytes, config, operationSignal),
    );
  } catch (error) {
    if (error instanceof ProcessingTimeoutError) {
      throwPdfParseError(
        'processing_timeout',
        `PDF processing exceeded maxProcessingMs (${String(limits.maxProcessingMs)}).`,
      );
    }
    if (isEncryptedPdfError(error)) {
      throwPdfParseError(
        'encrypted',
        'PDF is encrypted or password-protected; provide an unlocked copy.',
      );
    }
    if (isCorruptPdfError(error)) {
      throwPdfParseError(
        'corrupt',
        'PDF is corrupted or not a valid PDF document.',
      );
    }
    throw error;
  }
}

async function extractPdf(
  input: ParseDocumentInput,
  bytes: Uint8Array,
  { limits }: ParsePdfDocumentConfig,
  signal: AbortSignal,
): Promise<ParseDocumentResult> {
  const loadingTask = getDocument({
    data: bytes,
    useSystemFonts: true,
    disableFontFace: true,
    useWorkerFetch: false,
    password: '',
  });
  // `destroy` detiene el trabajo pendiente y libera la memoria del documento.
  const release = () => void loadingTask.destroy().catch(() => undefined);
  signal.addEventListener('abort', release, { once: true });
  try {
    const pdf = await loadingTask.promise;
    const pageCount = pdf.numPages;
    if (pageCount > limits.maxPages) {
      throwPdfParseError(
        'max_pages_exceeded',
        `PDF has ${String(pageCount)} pages; maxPages is ${String(limits.maxPages)}.`,
      );
    }

    const builder = new ExtractedDocumentBuilder();
    const blocks: ParsedBlock[] = [];
    const provenance: BlockProvenanceMap = {};
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      signal.throwIfAborted();
      const page = await pdf.getPage(pageNumber);
      const paragraphs = paragraphsFromTextContent(await page.getTextContent());
      page.cleanup();
      for (const text of paragraphs) {
        builder.separate('\n\n');
        const block = builder.paragraph({ text, links: [] });
        if (block !== undefined) {
          blocks.push(block);
          provenance[block.id] = { page: pageNumber };
        }
      }
      if (builder.length > limits.maxExtractedTextLength) {
        throwPdfParseError(
          'max_extracted_text_exceeded',
          `Extracted text exceeds maxExtractedTextLength (${String(limits.maxExtractedTextLength)}).`,
        );
      }
    }
    if (blocks.length === 0) {
      throwPdfParseError(
        'no_text',
        'PDF contains no extractable text (scanned or image-only documents require OCR).',
      );
    }

    const info = (await pdf.getMetadata()).info as Record<string, unknown>;
    const readInfo = (key: string): string | undefined => {
      const value = info[key];
      return typeof value === 'string' && value.trim() !== ''
        ? value.trim()
        : undefined;
    };
    const outline = await readOutline(pdf, signal);
    const properties = {
      author: readInfo('Author'),
      subject: readInfo('Subject'),
      keywords: readInfo('Keywords'),
      created: readInfo('CreationDate'),
      modified: readInfo('ModDate'),
    };

    return {
      document: {
        ...builder.finish(),
        metadata: {
          title: input.title ?? readInfo('Title'),
          mimeType: input.mimeType ?? 'application/pdf',
          encoding: input.encoding,
          frontmatter: {
            ...blockProvenanceToFrontmatter(provenance),
            pdf: {
              pageCount,
              ...Object.fromEntries(
                Object.entries(properties).filter(
                  (entry): entry is [string, string] => entry[1] !== undefined,
                ),
              ),
              ...(outline.length > 0 ? { outline } : {}),
            },
          },
        },
        blocks,
        tags: [],
      },
      warnings: [],
    };
  } finally {
    signal.removeEventListener('abort', release);
    release();
  }
}

function isEncryptedPdfError(error: unknown): boolean {
  if (error === null || typeof error !== 'object') {
    return false;
  }
  const record = error as Record<string, unknown>;
  if (record.name === 'PasswordException') {
    return true;
  }
  if (record.code === PasswordResponses.NEED_PASSWORD) {
    return true;
  }
  if (record.code === PasswordResponses.INCORRECT_PASSWORD) {
    return true;
  }
  const message = typeof record.message === 'string' ? record.message : '';
  return /password/i.test(message) || /encrypted/i.test(message);
}

function isCorruptPdfError(error: unknown): boolean {
  if (error === null || typeof error !== 'object') {
    return false;
  }
  const record = error as Record<string, unknown>;
  if (record.name === 'InvalidPDFException') {
    return true;
  }
  if (record.name === 'MissingPDFException') {
    return true;
  }
  const message = typeof record.message === 'string' ? record.message : '';
  return /invalid pdf/i.test(message) || /xref/i.test(message);
}
