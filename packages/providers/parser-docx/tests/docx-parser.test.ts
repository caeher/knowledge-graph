import {
  KnowledgeGraphProviderError,
  selectDocumentParser,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';

import { createDocxDocumentParserProvider } from '../src/index.js';
import { contentFromBytes, fixtureLatin1Content } from './fixture-bytes.js';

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

describe('createDocxDocumentParserProvider', () => {
  const docx = createDocxDocumentParserProvider();

  it('se selecciona por extensión docx', () => {
    const parser = selectDocumentParser([docx], {
      content: '',
      fileExtension: 'docx',
    });
    expect(parser?.name).toBe('docx');
  });

  it('extrae encabezados, listas, tablas, enlaces y propiedades', async () => {
    const { document } = await docx.parse(
      {
        content: fixtureLatin1Content('structured.docx'),
        encoding: 'latin1',
        fileExtension: 'docx',
      },
      processingContext,
    );

    const kinds = document.blocks.map((block) => block.kind);
    expect(kinds).toContain('heading');
    expect(kinds).toContain('list');
    expect(kinds).toContain('table');
    expect(document.sections.length).toBeGreaterThan(0);
    expect(
      document.links.some((link) => link.target.includes('example.com')),
    ).toBe(true);

    const meta = document.metadata.frontmatter?.docx as
      { creator?: string; subject?: string } | undefined;
    expect(meta?.creator).toBe('Knowledge Graph Tests');
    expect(meta?.subject).toBe('Parser validation');
    expect(document.metadata.title).toBe('Demo DOCX');
  });

  it('rechaza archivo corrupto', async () => {
    await expect(
      docx.parse(
        {
          content: 'not-a-zip',
          encoding: 'latin1',
          fileExtension: 'docx',
        },
        processingContext,
      ),
    ).rejects.toSatisfy((error: unknown) => {
      if (error instanceof KnowledgeGraphProviderError) {
        expect(error.context?.reason).toBe('corrupt');
      }
      return true;
    });
  });

  it('rechaza relación de compresión desproporcionada', async () => {
    const zip = new JSZip();
    zip.file(
      'word/document.xml',
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>ok</w:t></w:r></w:p></w:body></w:document>',
    );
    zip.file('expand.bin', 'Z'.repeat(800_000));
    const bytes = await zip.generateAsync({
      type: 'uint8array',
      compression: 'DEFLATE',
      compressionOptions: { level: 9 },
    });

    const strict = createDocxDocumentParserProvider({
      limits: { maxCompressionRatio: 20 },
    });

    await expect(
      strict.parse(
        {
          content: contentFromBytes(bytes),
          encoding: 'latin1',
          fileExtension: 'docx',
        },
        processingContext,
      ),
    ).rejects.toSatisfy((error: unknown) => {
      if (error instanceof KnowledgeGraphProviderError) {
        expect(error.context?.reason).toBe('compression_ratio_exceeded');
      }
      return true;
    });
  });
});
