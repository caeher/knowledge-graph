import { describe, expect, it } from 'vitest';

import { parseMarkdownDocument } from '../src/index.js';

const parse = (content: string) => parseMarkdownDocument({ content });

describe('frontmatter', () => {
  it('nunca ejecuta código', () => {
    const key = '__kgPwned';
    parse(`---js\n{ a: (globalThis.${key} = 1) }\n---\n\ntexto`);
    parse(`---\na: !!js/function 'function(){}'\n---\n`);
    expect(key in globalThis).toBe(false);
  });

  it('advierte siempre y conserva el cuerpo con sus rangos', () => {
    const content = '---\r\na: [\r\n---\r\n# Título';
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { document, warnings } = parse(content);
      expect(warnings.map((item) => item.code)).toEqual([
        'invalid_frontmatter',
      ]);
      const { range } = document.blocks[0]!;
      expect(content.slice(range.start, range.end)).toBe('# Título');
    }
  });

  it('solo produce valores JSON', () => {
    const { document } = parse('---\nfecha: 2024-01-02\nn: .inf\n---\n');
    expect(document.metadata.frontmatter).toEqual({
      fecha: '2024-01-02',
      n: null,
    });
  });

  it('rechaza alias que se expanden sin límite', () => {
    const lines = ['a0: &a0 [x, x, x, x, x, x, x, x, x, x]'];
    for (let level = 1; level < 9; level += 1) {
      const alias = `*a${String(level - 1)}`;
      lines.push(
        `a${String(level)}: &a${String(level)} [${Array(10).fill(alias).join(', ')}]`,
      );
    }
    expect(parse(`---\n${lines.join('\n')}\n---\n`).warnings).toHaveLength(1);
  });
});

describe('tablas y enlaces', () => {
  it('interpreta tablas con enlaces y wikilinks con alias', () => {
    const content =
      '| a | b |\n|---|:-:|\n| [[Nota\\|alias]] | [x](http://y) #tag |';
    const { document } = parse(content);
    expect(document.blocks[0]).toMatchObject({
      kind: 'table',
      align: [null, 'center'],
    });
    expect(document.links).toMatchObject([
      { kind: 'markdown', target: 'http://y', label: 'x' },
      { kind: 'wikilink', target: 'Nota', label: 'alias' },
    ]);
    expect(document.tags.map((tag) => tag.path)).toEqual(['tag']);
  });

  it('resuelve enlaces por referencia', () => {
    const { document } = parse('Ver [guía][g].\n\n[g]: ./guia.md');
    expect(document.links).toMatchObject([
      { target: './guia.md', label: 'guía' },
    ]);
  });
});

describe('etiquetas', () => {
  it('admite Unicode y evita URL, palabras, números y código', () => {
    const { document } = parse(
      '#niño/acción (#bien) C#no https://x.y/a#no [t](u#no) #123 \\#no ``a ` #no``',
    );
    expect(document.tags.map((tag) => tag.path)).toEqual([
      'niño/acción',
      'bien',
    ]);
  });
});
