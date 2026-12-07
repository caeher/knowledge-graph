import type {
  ParseDocumentInput,
  ParseDocumentResult,
  ParsedBlock,
  ParseWarning,
} from '@knowledge-graph/contracts';
import {
  getDocument,
  PasswordResponses,
} from 'pdfjs-dist/legacy/build/pdf.mjs';

import {
  blockProvenanceToFrontmatter,
  type BlockProvenanceMap,
} from './block-provenance.js';
import { buildSectionsFromHeadings } from './build-sections.js';
import { createIdGenerator } from './create-id-generator.js';
import { textFromTextContent } from './extract-page-text.js';
import { joinHyphenatedLineBreaks } from './join-hyphenated-lines.js';
import { readBinaryDocumentBytes } from './latin1-bytes.js';
import { throwPdfParseError } from './pdf-errors.js';
import type {
  ParsePdfDocumentConfig,
  ResolvedPdfParserLimits,
} from './parser-pdf-types.js';
import { withProcessingTimeout } from './with-processing-timeout.js';

export async function parsePdfDocument(
  input: ParseDocumentInput,
  config: ParsePdfDocumentConfig,
): Promise<ParseDocumentResult> {
  const bytes = readBinaryDocumentBytes(input);
  const limits: ResolvedPdfParserLimits = config.limits;

  if (bytes.byteLength > limits.maxCompressedBytes) {
    throwPdfParseError(
      'max_compressed_bytes_exceeded',
      `PDF size ${String(bytes.byteLength)} exceeds maxCompressedBytes (${String(limits.maxCompressedBytes)}).`,
    );
  }

  const warnings: ParseWarning[] = [];

  try {
    return await withProcessingTimeout(limits.maxProcessingMs, async () => {
      const loadingTask = getDocument({
        data: bytes,
        useSystemFonts: true,
        disableFontFace: true,
        useWorkerFetch: false,
        password: '',
      });

      const pdf = await loadingTask.promise;
      const pageCount = pdf.numPages;

      if (pageCount > limits.maxPages) {
        await pdf.destroy();
        throwPdfParseError(
          'max_pages_exceeded',
          `PDF has ${String(pageCount)} pages; maxPages is ${String(limits.maxPages)}.`,
        );
      }

      const pageTexts: string[] = [];
      for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
        const page = await pdf.getPage(pageNumber);
        const textContent = await page.getTextContent();
        const raw = textFromTextContent(textContent);
        pageTexts.push(joinHyphenatedLineBreaks(raw));
        page.cleanup();
      }

      const metadataResult = await pdf.getMetadata();
      const outline = await pdf.getOutline();
      await pdf.destroy();

      const fullText = pageTexts.join('\n\n');
      if (fullText.trim() === '') {
        throwPdfParseError(
          'no_text',
          'PDF contains no extractable text (scanned or image-only documents require OCR).',
        );
      }

      if (fullText.length > limits.maxExtractedTextLength) {
        throwPdfParseError(
          'max_extracted_text_exceeded',
          `Extracted text length ${String(fullText.length)} exceeds maxExtractedTextLength (${String(limits.maxExtractedTextLength)}).`,
        );
      }

      const nextBlockId = createIdGenerator('b');
      const blocks: ParsedBlock[] = [];
      const provenance: BlockProvenanceMap = {};
      const sourceParts: string[] = [];
      let offset = 0;

      for (let pageIndex = 0; pageIndex < pageTexts.length; pageIndex += 1) {
        const pageNumber = pageIndex + 1;
        if (pageIndex > 0) {
          appendToSource(sourceParts, '\n\n');
          offset += 2;
        }

        const paragraphs = splitParagraphs(pageTexts[pageIndex] ?? '');
        for (
          let paragraphIndex = 0;
          paragraphIndex < paragraphs.length;
          paragraphIndex += 1
        ) {
          if (paragraphIndex > 0) {
            appendToSource(sourceParts, '\n');
            offset += 1;
          }
          const paragraph = paragraphs[paragraphIndex]!;
          if (paragraph.trim() === '') {
            continue;
          }
          const blockStart = offset;
          appendToSource(sourceParts, paragraph);
          offset += paragraph.length;

          const blockId = nextBlockId();
          blocks.push({
            id: blockId,
            kind: 'paragraph',
            text: paragraph,
            range: { start: blockStart, end: offset },
          });
          provenance[blockId] = { page: pageNumber };
        }
      }

      const sourceLength = offset;
      const sections = buildSectionsFromHeadings([], sourceLength);

      const info = metadataResult.info as Record<string, unknown> | null;
      const title =
        input.title ??
        (typeof info?.['Title'] === 'string' && info['Title'].trim() !== ''
          ? info['Title']
          : undefined);

      const frontmatter = {
        ...blockProvenanceToFrontmatter(provenance),
        pdf: {
          pageCount,
          ...(typeof info?.['Author'] === 'string'
            ? { author: info['Author'] }
            : {}),
          ...(typeof info?.['Subject'] === 'string'
            ? { subject: info['Subject'] }
            : {}),
          ...(typeof info?.['Keywords'] === 'string'
            ? { keywords: info['Keywords'] }
            : {}),
          ...(outline !== null && outline.length > 0
            ? { outlineItems: outline.length }
            : {}),
        },
      };

      return {
        document: {
          sourceLength,
          metadata: {
            title,
            mimeType: input.mimeType ?? 'application/pdf',
            encoding: input.encoding,
            frontmatter,
          },
          blocks,
          sections,
          links: [],
          tags: [],
        },
        warnings,
      };
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'processing_timeout') {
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

function appendToSource(parts: string[], chunk: string): void {
  parts.push(chunk);
}

function splitParagraphs(pageText: string): string[] {
  const normalized = pageText.replace(/\r\n/gu, '\n').trim();
  if (normalized === '') {
    return [];
  }
  return normalized.split(/\n/u).filter((line) => line.trim() !== '');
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
