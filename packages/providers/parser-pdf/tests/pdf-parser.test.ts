import {
  KnowledgeGraphProviderError,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import { describe, expect, it } from 'vitest';

import {
  createPdfDocumentParserProvider,
  readBlockProvenancePage,
} from '../src/index.js';
import { fixtureLatin1Content } from './fixture-bytes.js';
import { joinHyphenatedLineBreaks } from '../src/join-hyphenated-lines.js';

const processingContext = {
  signal: new AbortController().signal,
  workspace: { root: 'test' },
  executionId: 'test',
  logger: {
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
  },
} satisfies ProcessingContext;

describe('joinHyphenatedLineBreaks', () => {
  it('une palabras cortadas con guión', () => {
    expect(joinHyphenatedLineBreaks('know-\nledge')).toBe('knowledge');
  });
});

describe('createPdfDocumentParserProvider', () => {
  const pdf = createPdfDocumentParserProvider();

  it('asigna número de página a cada bloque', async () => {
    const result = await pdf.parse(
      {
        content: fixtureLatin1Content('two-pages.pdf'),
        encoding: 'latin1',
        mimeType: 'application/pdf',
      },
      processingContext,
    );

    expect(result.document.blocks.length).toBeGreaterThan(0);
    for (const block of result.document.blocks) {
      const page = readBlockProvenancePage(
        result.document.metadata.frontmatter,
        block.id,
      );
      expect(page).toBeGreaterThan(0);
    }
    const pages = result.document.blocks.map(
      (block) =>
        readBlockProvenancePage(
          result.document.metadata.frontmatter,
          block.id,
        ) ?? 0,
    );
    expect(pages).toContain(1);
    expect(pages).toContain(2);
  });

  it('extrae metadatos e incluye pageCount', async () => {
    const result = await pdf.parse(
      {
        content: fixtureLatin1Content('two-pages.pdf'),
        encoding: 'latin1',
        mimeType: 'application/pdf',
      },
      processingContext,
    );
    const pdfMeta = result.document.metadata.frontmatter?.pdf as
      { pageCount?: number } | undefined;
    expect(pdfMeta?.pageCount).toBe(2);
  });

  it('rechaza PDF sin texto extraíble', async () => {
    await expect(
      pdf.parse(
        {
          content: fixtureLatin1Content('no-text.pdf'),
          encoding: 'latin1',
          mimeType: 'application/pdf',
        },
        processingContext,
      ),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(KnowledgeGraphProviderError);
      if (error instanceof KnowledgeGraphProviderError) {
        expect(error.context?.reason).toBe('no_text');
      }
      return true;
    });
  });

  it('rechaza PDF cifrado', async () => {
    await expect(
      pdf.parse(
        {
          content: fixtureLatin1Content('encrypted.pdf'),
          encoding: 'latin1',
          mimeType: 'application/pdf',
        },
        processingContext,
      ),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(KnowledgeGraphProviderError);
      if (error instanceof KnowledgeGraphProviderError) {
        expect(error.context?.reason).toBe('encrypted');
      }
      return true;
    });
  });

  it('rechaza PDF corrupto', async () => {
    await expect(
      pdf.parse(
        {
          content: fixtureLatin1Content('corrupt.pdf'),
          encoding: 'latin1',
          mimeType: 'application/pdf',
        },
        processingContext,
      ),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(KnowledgeGraphProviderError);
      if (error instanceof KnowledgeGraphProviderError) {
        expect(error.context?.reason).toBe('corrupt');
      }
      return true;
    });
  });

  it('respeta maxPages', async () => {
    const limited = createPdfDocumentParserProvider({
      limits: { maxPages: 1 },
    });
    await expect(
      limited.parse(
        {
          content: fixtureLatin1Content('two-pages.pdf'),
          encoding: 'latin1',
          mimeType: 'application/pdf',
        },
        processingContext,
      ),
    ).rejects.toSatisfy((error: unknown) => {
      if (error instanceof KnowledgeGraphProviderError) {
        expect(error.context?.reason).toBe('max_pages_exceeded');
      }
      return true;
    });
  });
});
