import {
  selectDocumentParser,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import { describe, expect, it } from 'vitest';

import {
  createMarkdownDocumentParserProvider,
  createPlainTextDocumentParserProvider,
  parseMarkdownDocument,
} from '../src/index.js';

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

describe('parseMarkdownDocument', () => {
  it('extrae wikilinks, etiquetas y alias del frontmatter', () => {
    const content = [
      '---',
      'title: Mi nota',
      'aliases:',
      '  - AliasUno',
      'tags: ignore',
      '---',
      '',
      '# Intro #tema/principal',
      '',
      'Enlace [[Destino|alias]] y ![[Incrustar#^abc]].',
      '',
      '- item [[Lista]]',
    ].join('\n');

    const { document, warnings } = parseMarkdownDocument({
      content,
      mimeType: 'text/markdown',
    });

    expect(warnings).toHaveLength(0);
    expect(document.metadata.title).toBe('Mi nota');
    expect(document.metadata.aliases).toEqual(['AliasUno']);
    expect(document.tags.map((tag) => tag.path)).toContain('tema/principal');
    expect(document.links.some((link) => link.kind === 'wikilink')).toBe(true);
    expect(document.links.some((link) => link.kind === 'embed')).toBe(true);
    expect(
      document.links.find(
        (link) => link.kind === 'wikilink' && link.target === 'Destino',
      ),
    ).toMatchObject({
      label: 'alias',
    });
    expect(document.links.find((link) => link.kind === 'embed')).toMatchObject({
      target: 'Incrustar',
      blockRef: 'abc',
    });
    expect(document.sections.length).toBeGreaterThan(0);
    expect(document.blocks.length).toBeGreaterThan(0);
  });

  it('no interpreta wikilinks ni etiquetas dentro de bloques de código', () => {
    const content = [
      'Párrafo [[fuera]] #visible',
      '',
      '```text',
      '[[dentro]]',
      '#oculto',
      '```',
      '',
      'Texto con `[[inline]]` y #inline',
    ].join('\n');

    const { document } = parseMarkdownDocument({ content });
    const wikilinks = document.links.filter((link) => link.kind !== 'markdown');
    const paths = document.tags.map((tag) => tag.path);

    expect(wikilinks).toHaveLength(1);
    expect(wikilinks[0]?.target).toBe('fuera');
    expect(paths).toEqual(['visible', 'inline']);
    expect(document.blocks.some((block) => block.kind === 'code_block')).toBe(
      true,
    );
  });

  it('asigna rangos dentro del texto original a cada bloque', () => {
    const content = '# Título\n\nPárrafo.';
    const { document } = parseMarkdownDocument({ content });

    for (const block of document.blocks) {
      expect(block.range.start).toBeGreaterThanOrEqual(0);
      expect(block.range.end).toBeLessThanOrEqual(content.length);
      expect(block.range.start).toBeLessThan(block.range.end);
      expect(content.slice(block.range.start, block.range.end).length).toBe(
        block.range.end - block.range.start,
      );
    }
  });

  it('emite advertencia con frontmatter inválido y sigue procesando', () => {
    const content = '---\n: bad\nyaml: [\n---\n\n# Ok [[Nota]]';
    const { document, warnings } = parseMarkdownDocument({ content });

    expect(warnings.some((w) => w.code === 'invalid_frontmatter')).toBe(true);
    expect(document.blocks.some((block) => block.kind === 'heading')).toBe(
      true,
    );
    expect(document.links.some((link) => link.target === 'Nota')).toBe(true);
  });
});

describe('parser providers', () => {
  it('resuelve markdown frente a texto plano', async () => {
    const markdown = createMarkdownDocumentParserProvider();
    const plain = createPlainTextDocumentParserProvider();
    const parser = selectDocumentParser([markdown, plain], {
      content: '# H',
      mimeType: 'text/markdown',
    });
    expect(parser?.name).toBe('markdown');
    const result = await parser!.parse(
      { content: '# H', mimeType: 'text/markdown' },
      processingContext,
    );
    expect(result.document.blocks[0]?.kind).toBe('heading');
  });
});
