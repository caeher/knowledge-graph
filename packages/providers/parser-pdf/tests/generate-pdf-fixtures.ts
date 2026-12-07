import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { PDFDocument, StandardFonts } from 'pdf-lib';

const fixturesDirectory = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
);

async function writeTwoPages(): Promise<void> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page1 = pdf.addPage([400, 200]);
  page1.drawText('Alpha page one', { x: 50, y: 100, size: 14, font });
  const page2 = pdf.addPage([400, 200]);
  page2.drawText('Beta page two', { x: 50, y: 100, size: 14, font });
  const bytes = await pdf.save();
  fs.writeFileSync(path.join(fixturesDirectory, 'two-pages.pdf'), bytes);
}

async function writeNoText(): Promise<void> {
  const pdf = await PDFDocument.create();
  pdf.addPage([200, 200]);
  const bytes = await pdf.save();
  fs.writeFileSync(path.join(fixturesDirectory, 'no-text.pdf'), bytes);
}

async function writeHyphenation(): Promise<void> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([400, 200]);
  page.drawText('know-', { x: 50, y: 150, size: 12, font });
  page.drawText('ledge', { x: 50, y: 130, size: 12, font });
  const bytes = await pdf.save();
  fs.writeFileSync(path.join(fixturesDirectory, 'hyphen-break.pdf'), bytes);
}

await writeTwoPages();
await writeNoText();
await writeHyphenation();
