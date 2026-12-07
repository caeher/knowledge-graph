import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import PDFDocument from 'pdfkit';

const outPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'encrypted.pdf',
);

await new Promise<void>((resolve, reject) => {
  const doc = new PDFDocument({
    userPassword: 'secret',
    ownerPassword: 'owner',
  });
  const stream = fs.createWriteStream(outPath);
  doc.pipe(stream);
  doc.fontSize(14).text('Encrypted body', 50, 80);
  doc.end();
  stream.on('finish', () => resolve());
  stream.on('error', reject);
});
