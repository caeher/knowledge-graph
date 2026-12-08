import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  selectDocumentParser,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import { describe, expect, it } from 'vitest';

import {
  createHtmlDocumentParserProvider,
  parseHtmlDocument,
} from '../src/index.js';

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const fixturesDirectory = path.join(testDirectory, 'fixtures');

function loadFixture(name: string): string {
  return readFileSync(path.join(fixturesDirectory, name), 'utf8');
}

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

describe('parseHtmlDocument', () => {
  it('extrae contenido principal y metadatos en un artículo de blog', () => {
    const content = loadFixture('blog-article.html');
    const { document, warnings } = parseHtmlDocument(
      {
        content,
        mimeType: 'text/html',
        origin: {
          uri: 'https://example.com/blog/grafos-conocimiento.html',
        },
      },
      { extractMainContent: true },
    );

    expect(warnings).toHaveLength(0);
    expect(document.metadata.title).toBe('Notas sobre grafos de conocimiento');
    expect(document.metadata.frontmatter).toMatchObject({
      author: 'Ana García',
      language: 'es',
      canonicalUrl: 'https://example.com/blog/grafos-conocimiento.html',
    });
    expect(document.metadata.frontmatter?.openGraph).toMatchObject({
      'og:title': 'Notas sobre grafos de conocimiento',
    });
    expect(document.metadata.frontmatter?.jsonLd).toBeDefined();

    const bodyText = document.blocks
      .filter((block) => block.kind === 'paragraph' || block.kind === 'heading')
      .map((block) => ('text' in block ? block.text : ''))
      .join(' ');
    expect(bodyText).toContain('grafos conectan entidades');
    expect(bodyText.toLowerCase()).not.toContain('patrocinado');
    expect(bodyText.toLowerCase()).not.toContain('publicidad oculta');

    const introLink = document.links.find((link) =>
      link.target.includes('/docs/intro.html'),
    );
    expect(introLink).toMatchObject({
      target: 'https://example.com/docs/intro.html',
    });
  });

  it('conserva listas, código y secciones sin extracción Readability', () => {
    const content = loadFixture('blog-article.html');
    const { document } = parseHtmlDocument(
      {
        content,
        origin: { uri: 'https://example.com/blog/grafos-conocimiento.html' },
      },
      { extractMainContent: false },
    );

    expect(document.blocks.some((block) => block.kind === 'list')).toBe(true);
    expect(document.blocks.some((block) => block.kind === 'code_block')).toBe(
      true,
    );
    expect(document.sections.length).toBeGreaterThan(0);
  });

  it('parsea documentación con tablas, listas ordenadas y enlaces relativos', () => {
    const content = loadFixture('documentation-page.html');
    const { document } = parseHtmlDocument(
      {
        content,
        mimeType: 'text/html',
        origin: { uri: 'https://docs.example.com/docs/api/reference.html' },
      },
      { extractMainContent: true },
    );

    expect(document.blocks.some((block) => block.kind === 'table')).toBe(true);
    const orderedList = document.blocks.find(
      (block) => block.kind === 'list' && block.ordered,
    );
    expect(orderedList).toBeDefined();

    const ingestLink = document.links.find((link) =>
      link.target.endsWith('/docs/api/ingest.html'),
    );
    expect(ingestLink?.target).toBe(
      'https://docs.example.com/docs/api/ingest.html',
    );

    const externalLink = document.links.find((link) =>
      link.target.startsWith('https://example.org/'),
    );
    expect(externalLink).toBeDefined();
  });

  it('procesa un layout de noticias sin ejecutar scripts ni incluir contenido oculto', () => {
    const content = loadFixture('news-layout.html');
    const { document } = parseHtmlDocument(
      {
        content,
        mimeType: 'text/html',
        origin: { uri: 'https://diario.mx/tech/ia-local-2025.html' },
      },
      { extractMainContent: true },
    );

    expect(document.metadata.frontmatter?.publishedAt).toBe(
      '2025-01-08T18:30:00-06:00',
    );
    expect(content).toContain('<script');
    expect(
      document.blocks.every(
        (block) =>
          block.kind !== 'html' ||
          !('value' in block && block.value.includes('fetch(')),
      ),
    ).toBe(true);

    const visibleText = document.blocks
      .map((block) => ('text' in block ? block.text : ''))
      .join(' ');
    expect(visibleText.toLowerCase()).not.toContain('texto promocional oculto');
  });

  it('permite desactivar la extracción del contenido principal', () => {
    const content = loadFixture('blog-article.html');
    const withMain = parseHtmlDocument(
      {
        content,
        origin: { uri: 'https://example.com/blog/grafos-conocimiento.html' },
      },
      { extractMainContent: true },
    );
    const fullBody = parseHtmlDocument(
      {
        content,
        origin: { uri: 'https://example.com/blog/grafos-conocimiento.html' },
      },
      { extractMainContent: false },
    );

    expect(fullBody.document.blocks.length).toBeGreaterThan(
      withMain.document.blocks.length,
    );
  });
});

describe('createHtmlDocumentParserProvider', () => {
  it('se selecciona por MIME y expone capacidades HTML', async () => {
    const html = createHtmlDocumentParserProvider();
    const parser = selectDocumentParser([html], {
      content: '<html><body><p>Hola</p></body></html>',
      mimeType: 'text/html',
    });
    expect(parser?.name).toBe('html');

    const { document } = await html.parse(
      {
        content: loadFixture('blog-article.html'),
        mimeType: 'text/html',
        origin: {
          uri: 'https://example.com/blog/grafos-conocimiento.html',
        },
      },
      processingContext,
    );
    expect(document.metadata.mimeType).toBe('text/html');
    expect(document.blocks.length).toBeGreaterThan(0);
  });
});
