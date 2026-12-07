import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  Document,
  ExternalHyperlink,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
} from 'docx';

const fixturesDirectory = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
);

const structured = new Document({
  title: 'Demo DOCX',
  creator: 'Knowledge Graph Tests',
  subject: 'Parser validation',
  description: 'Fixture with headings, list, table and link',
  keywords: 'docx,test',
  sections: [
    {
      children: [
        new Paragraph({
          text: 'Intro paragraph',
        }),
        new Paragraph({
          text: 'Chapter title',
          heading: HeadingLevel.HEADING_1,
        }),
        new Paragraph({
          text: 'Bullet alpha',
          bullet: { level: 0 },
        }),
        new Paragraph({
          text: 'Bullet beta',
          bullet: { level: 0 },
        }),
        new Table({
          rows: [
            new TableRow({
              children: [
                new TableCell({ children: [new Paragraph('A1')] }),
                new TableCell({ children: [new Paragraph('B1')] }),
              ],
            }),
            new TableRow({
              children: [
                new TableCell({ children: [new Paragraph('A2')] }),
                new TableCell({ children: [new Paragraph('B2')] }),
              ],
            }),
          ],
        }),
        new Paragraph({
          children: [
            new ExternalHyperlink({
              children: [
                new TextRun({ text: 'Example link', style: 'Hyperlink' }),
              ],
              link: 'https://example.com/docs',
            }),
          ],
        }),
      ],
    },
  ],
});

const bytes = await Packer.toBuffer(structured);
fs.mkdirSync(fixturesDirectory, { recursive: true });
fs.writeFileSync(path.join(fixturesDirectory, 'structured.docx'), bytes);
