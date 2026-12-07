import PDFKit from 'pdfkit';
import { describe, expect, it } from 'vitest';

import {
  createPdfDocumentParserProvider,
  readPagesInRange,
} from '../src/index.js';
import { joinHyphenatedLineBreaks } from '../src/join-hyphenated-lines.js';
import { bytesToLatin1String } from '../src/latin1-bytes.js';

const noop = () => undefined;
const ctx = {
  signal: new AbortController().signal,
  workspace: { root: 'w' },
  executionId: 'e',
  logger: { debug: noop, info: noop, warn: noop, error: noop },
};

async function createPdf(draw: (doc: PDFKit.PDFDocument) => void) {
  const doc = new PDFKit({ size: [600, 800], margin: 0 });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise((resolve) => doc.on('end', resolve));
  doc.fontSize(10);
  draw(doc);
  doc.end();
  await finished;
  return {
    content: bytesToLatin1String(Buffer.concat(chunks)),
    encoding: 'binary',
    mimeType: 'application/pdf',
  };
}

const parse = async (
  draw: (doc: PDFKit.PDFDocument) => void,
  signal = ctx.signal,
) =>
  (
    await createPdfDocumentParserProvider().parse(await createPdf(draw), {
      ...ctx,
      signal,
    })
  ).document;

const line = (doc: PDFKit.PDFDocument, text: string, x: number, y: number) =>
  doc.text(text, x, y, { lineBreak: false });

describe('texto', () => {
  it('lee por columnas bajo un título a todo el ancho', async () => {
    const document = await parse((doc) => {
      line(doc, 'Un título bastante largo que ocupa '.repeat(3), 40, 40);
      for (let index = 0; index < 8; index += 1) {
        const y = 80 + index * 12;
        line(doc, `izquierda número ${String(index)} con texto`, 40, y);
        line(doc, `derecha número ${String(index)} con texto`, 320, y);
      }
    });
    const text = document.text!;
    expect(text.indexOf('título')).toBeLessThan(text.indexOf('izquierda'));
    expect(text.indexOf('izquierda número 7')).toBeLessThan(
      text.indexOf('derecha número 0'),
    );
  });

  it('mantiene las filas de una tabla y agrupa líneas en párrafos', async () => {
    const document = await parse((doc) => {
      for (let index = 0; index < 5; index += 1) {
        line(doc, `a${String(index)}`, 40, 40 + index * 12);
        line(doc, `b${String(index)}`, 300, 40 + index * 12);
      }
      line(doc, 'Otro párrafo con una pala-', 40, 200);
      line(doc, 'bra cortada.', 40, 212);
    });
    expect(document.text).toContain('a0\tb0\na1\tb1');
    expect(document.blocks).toHaveLength(2);
    expect(document.text).toContain('una palabra cortada.');
    for (const block of document.blocks) {
      expect(document.text!.slice(block.range.start, block.range.end)).toBe(
        'text' in block ? block.text : '',
      );
    }
  });

  it('une guiones encadenados sin tocar intervalos ni nombres', () => {
    expect(joinHyphenatedLineBreaks('in-\nter-\nna 10-\n20 X-\nY')).toBe(
      'interna 10-\n20 X-\nY',
    );
  });
});

it('incluye el índice con páginas y localiza la página de un rango', async () => {
  const document = await parse((doc) => {
    line(doc, 'Primera', 40, 40);
    const chapter = doc.outline.addItem('Capítulo 1');
    doc.addPage();
    line(doc, 'Segunda', 40, 40);
    chapter.addItem('Sección 1.1');
  });
  expect(document.metadata.frontmatter?.['pdf']).toMatchObject({
    outline: [
      {
        title: 'Capítulo 1',
        page: 1,
        children: [{ title: 'Sección 1.1', page: 2 }],
      },
    ],
  });
  const start = document.text!.indexOf('Segunda');
  expect(readPagesInRange(document, { start, end: start + 3 })).toEqual([2]);
  expect(
    readPagesInRange(document, { start: 0, end: document.sourceLength }),
  ).toEqual([1, 2]);
});

it('atiende la cancelación', async () => {
  await expect(
    parse((doc) => line(doc, 'x', 40, 40), AbortSignal.abort()),
  ).rejects.toMatchObject({ code: 'cancelled' });
});
