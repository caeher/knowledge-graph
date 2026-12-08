import type { ParsedBlock } from '@caeher/knowledge-graph-contracts';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';

import { createDocxDocumentParserProvider } from '../src/index.js';
import { contentFromBytes } from './fixture-bytes.js';

const noop = () => undefined;
const ctx = {
  signal: new AbortController().signal,
  workspace: { root: 'w' },
  executionId: 'e',
  logger: { debug: noop, info: noop, warn: noop, error: noop },
};

const STYLES = `<w:styles>
  <w:style w:styleId="Ttulo1"><w:name w:val="heading 1"/></w:style>
  <w:style w:styleId="Mio"><w:name w:val="Mío"/><w:basedOn w:val="Ttulo1"/></w:style>
</w:styles>`;
const NUMBERING = `<w:numbering>
  <w:abstractNum w:abstractNumId="7">
    <w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl>
    <w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/></w:lvl>
  </w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="7"/></w:num>
</w:numbering>`;
const RELS = `<Relationships><Relationship Id="r1" Target="https://x.test/"
  Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink"/></Relationships>`;

async function createDocx(body: string, extra: Record<string, string> = {}) {
  const zip = new JSZip();
  const files = {
    'word/document.xml': `<?xml version="1.0"?><w:document><w:body>${body}</w:body></w:document>`,
    'word/styles.xml': STYLES,
    'word/numbering.xml': NUMBERING,
    'word/_rels/document.xml.rels': RELS,
    ...extra,
  };
  for (const [name, content] of Object.entries(files)) {
    zip.file(name, content);
  }
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

const parseBytes = (bytes: Uint8Array, limits = {}) =>
  createDocxDocumentParserProvider({ limits }).parse(
    { content: contentFromBytes(bytes), encoding: 'binary' },
    ctx,
  );
const parse = async (body: string, extra?: Record<string, string>) =>
  (await parseBytes(await createDocx(body, extra))).document;

const t = (text: string) =>
  `<w:r><w:t xml:space="preserve">${text}</w:t></w:r>`;
const p = (content: string, properties = '') =>
  `<w:p><w:pPr>${properties}</w:pPr>${content}</w:p>`;
const item = (text: string, level: number) =>
  p(
    t(text),
    `<w:numPr><w:ilvl w:val="${String(level)}"/><w:numId w:val="1"/></w:numPr>`,
  );

function flatten(blocks: readonly ParsedBlock[]): ParsedBlock[] {
  return blocks.flatMap((block) => [
    block,
    ...('children' in block ? flatten(block.children) : []),
  ]);
}

describe('contenido', () => {
  it('conserva orden, espacios, números y enlaces en su posición', async () => {
    const document = await parse(
      [
        p(t('Uno ') + t('2024') + t(' &amp; &#233;')),
        `<w:tbl><w:tr><w:tc>${p(t('a'))}${p(t('b'))}</w:tc><w:tc>${p(t('c'))}</w:tc></w:tr></w:tbl>`,
        p(
          t('Ver ') +
            `<w:hyperlink r:id="r1">${t('esto')}</w:hyperlink>` +
            t(' ya'),
        ),
        p(
          '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> HYPERLINK "https://y.test/" </w:instrText></w:r>' +
            `<w:r><w:fldChar w:fldCharType="separate"/></w:r>${t('campo')}<w:r><w:fldChar w:fldCharType="end"/></w:r>`,
        ),
        `<w:sdt><w:sdtContent>${p(`<w:ins>${t('nuevo')}</w:ins><w:del><w:r><w:delText>viejo</w:delText></w:r></w:del>`)}</w:sdtContent></w:sdt>`,
      ].join(''),
    );
    expect(document.text).toBe(
      'Uno 2024 & é\n\na\nb\tc\n\nVer esto ya\n\ncampo\n\nnuevo',
    );
    expect(document.blocks.map((block) => block.kind)).toEqual([
      'paragraph',
      'table',
      'paragraph',
      'paragraph',
      'paragraph',
    ]);
    expect(
      document.links.map((link) => [
        link.target,
        document.text!.slice(link.range.start, link.range.end),
      ]),
    ).toEqual([
      ['https://x.test/', 'esto'],
      ['https://y.test/', 'campo'],
    ]);
    for (const block of flatten(document.blocks)) {
      if ('text' in block) {
        expect(document.text!.slice(block.range.start, block.range.end)).toBe(
          block.text,
        );
      }
    }
  });

  it('reconoce estilos localizados o heredados y listas numeradas anidadas', async () => {
    const document = await parse(
      p(t('T1'), '<w:pStyle w:val="Ttulo1"/>') +
        p(t('T2'), '<w:pStyle w:val="Mio"/>') +
        p(t('T3'), '<w:outlineLvl w:val="2"/>') +
        item('a', 0) +
        item('a.1', 1) +
        item('b', 0),
    );
    expect(document.sections.map((section) => section.level)).toEqual([
      1, 1, 3,
    ]);
    expect(document.blocks.at(-1)).toMatchObject({
      kind: 'list',
      ordered: true,
      children: [
        {
          children: [
            { text: 'a' },
            { kind: 'list', ordered: false, children: [{}] },
          ],
        },
        { children: [{ text: 'b' }] },
      ],
    });
  });

  it('lee propiedades con atributos o valores numéricos', async () => {
    const document = await parse(p(t('x')), {
      'docProps/core.xml':
        '<cp:coreProperties><dc:title>2024</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">2024-01-01T00:00:00Z</dcterms:created></cp:coreProperties>',
    });
    expect(document.metadata.title).toBe('2024');
    expect(document.metadata.frontmatter).toEqual({
      docx: { created: '2024-01-01T00:00:00Z' },
    });
  });
});

describe('errores específicos', () => {
  const reason = (value: string) => ({ context: { reason: value } });

  it('mide la descompresión real aunque el ZIP declare otro tamaño', async () => {
    const bytes = await createDocx(p(t('Z'.repeat(2_000_000))));
    // Falsea el tamaño declarado en el directorio central.
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let offset = 0; offset < bytes.length - 4; offset += 1) {
      if (view.getUint32(offset, true) === 0x02014b50) {
        view.setUint32(offset + 24, 10, true);
      }
    }
    await expect(
      parseBytes(bytes, { maxCompressionRatio: 50 }),
    ).rejects.toMatchObject(reason('compression_ratio_exceeded'));
    await expect(
      parseBytes(bytes, {
        maxCompressionRatio: 1e9,
        maxUncompressedBytes: 1e5,
      }),
    ).rejects.toMatchObject(reason('max_uncompressed_bytes_exceeded'));
  });

  it('distingue cifrado, vacío y corrupto', async () => {
    await expect(
      parseBytes(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1])),
    ).rejects.toMatchObject(reason('encrypted'));
    await expect(parse(p(''))).rejects.toMatchObject(reason('no_text'));
    await expect(parseBytes(new Uint8Array([1, 2]))).rejects.toMatchObject(
      reason('corrupt'),
    );
  });
});
