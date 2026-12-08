import type { ParsedBlock } from '@caeher/knowledge-graph-contracts';
import { expect, it } from 'vitest';

import { parseHtmlDocument } from '../src/index.js';

function parse(content: string, uri = 'https://x.test/a/b.html') {
  return parseHtmlDocument(
    { content, origin: { uri } },
    { extractMainContent: false },
  ).document;
}

function flatten(blocks: readonly ParsedBlock[]): ParsedBlock[] {
  return blocks.flatMap((block) => [
    block,
    ...('children' in block ? flatten(block.children) : []),
  ]);
}

it('cada bloque y enlace coincide con su rango del texto extraído', () => {
  const document = parse(`<html><body>
    suelto <b>en</b> línea
    <div><h1>Título  &amp; más</h1><p>Uno<br>dos &eacute;</p></div>
    <ul><li>a <a href="c.html">enlace  x</a><ul><li>b</li></ul></li></ul>
    <figure><img alt="foto"><figcaption>Pie</figcaption></figure>
    <details><summary>S</summary>Detalle</details>
    <dl><dt>T</dt><dd>D</dd></dl>
    <pre><code class="language-c++">x  =  1;
  y</code></pre>
    <table><caption>C</caption><tr><th>h</th><th></th></tr>
      <tr><td>1 <a href="/z">z</a></td><td><table><tr><td>n</td></tr></table></td></tr></table>
    </body></html>`);
  const all = flatten(document.blocks);
  let previous = 0;
  for (const block of all) {
    const slice = document.text!.slice(block.range.start, block.range.end);
    if ('text' in block) {
      expect(slice).toBe(block.text);
      expect(block.range.start).toBeGreaterThanOrEqual(previous);
      previous = block.range.end;
    }
    if (block.kind === 'code_block') {
      expect(slice).toBe('x  =  1;\n  y');
      expect(block.lang).toBe('c++');
    }
  }
  for (const link of document.links) {
    expect(document.text!.slice(link.range.start, link.range.end)).toBe(
      link.label,
    );
  }
  expect(document.links.map((link) => link.target)).toEqual([
    'https://x.test/a/c.html',
    'https://x.test/z',
  ]);
  const texts = all.flatMap((block) => ('text' in block ? [block.text] : []));
  expect(texts).toEqual([
    'suelto en línea',
    'Título & más',
    'Uno\ndos é',
    'a enlace x',
    'b',
    'foto',
    'Pie',
    'S',
    'Detalle',
    'T',
    'D',
    'C',
    'h',
    '',
    '1 z',
    'n',
  ]);
  expect(all.filter((block) => block.kind === 'table')).toHaveLength(1);
});

it('omite contenido oculto con cualquier espaciado y usa la base declarada', () => {
  const document = parse(
    `<html><head><base href="/base/"></head><body>
      <p style="color: red; display : none">no</p>
      <p>sí <span style="visibility: hidden">no</span><a href="x">x</a>
      <a href="javascript:alert(1)">js</a></p></body></html>`,
  );
  expect(document.text).toBe('sí x js');
  expect(document.links.map((link) => link.target)).toEqual([
    'https://x.test/base/x',
  ]);
});

it('acepta fragmentos sin html ni body', () => {
  expect(parse('<h2>A</h2><p>b').text).toBe('A\n\nb');
  expect(parse('<title>T</title><p>b</p>').text).not.toBe('');
});
