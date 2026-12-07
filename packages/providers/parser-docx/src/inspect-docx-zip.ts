import JSZip from 'jszip';

import { throwDocxParseError } from './docx-errors.js';
import type { ResolvedDocxParserLimits } from './parser-docx-types.js';

export interface DocxZipParts {
  readonly documentXml: string;
  readonly coreXml?: string | undefined;
  readonly documentRelsXml?: string | undefined;
}

export async function readDocxZipParts(
  bytes: Uint8Array,
  limits: ResolvedDocxParserLimits,
): Promise<DocxZipParts> {
  if (bytes.byteLength > limits.maxCompressedBytes) {
    throwDocxParseError(
      'max_compressed_bytes_exceeded',
      `DOCX size ${String(bytes.byteLength)} exceeds maxCompressedBytes (${String(limits.maxCompressedBytes)}).`,
    );
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throwDocxParseError(
      'corrupt',
      'DOCX archive is corrupted or not a valid ZIP file.',
    );
  }

  let uncompressedTotal = 0;
  for (const name of Object.keys(zip.files)) {
    const entry = zip.files[name];
    if (entry === undefined || entry.dir) {
      continue;
    }
    const data = (
      entry as JSZip.JSZipObject & {
        readonly _data?: { readonly uncompressedSize?: number };
      }
    )._data;
    uncompressedTotal += data?.uncompressedSize ?? 0;
  }

  const ratio =
    bytes.byteLength === 0
      ? uncompressedTotal
      : uncompressedTotal / bytes.byteLength;
  if (ratio > limits.maxCompressionRatio) {
    throwDocxParseError(
      'compression_ratio_exceeded',
      `DOCX compression ratio ${ratio.toFixed(1)} exceeds maxCompressionRatio (${String(limits.maxCompressionRatio)}).`,
    );
  }

  const documentEntry = zip.file('word/document.xml');
  if (documentEntry === null) {
    throwDocxParseError('corrupt', 'DOCX is missing word/document.xml.');
  }

  const documentXml = await documentEntry.async('string');
  const coreEntry = zip.file('docProps/core.xml');
  const relsEntry = zip.file('word/_rels/document.xml.rels');
  const coreXml =
    coreEntry === null ? undefined : await coreEntry.async('string');
  const documentRelsXml =
    relsEntry === null ? undefined : await relsEntry.async('string');

  return { documentXml, coreXml, documentRelsXml };
}
