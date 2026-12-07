import { Readable } from 'node:stream';

import JSZip from 'jszip';

import { throwDocxParseError } from './docx-errors.js';
import type { ResolvedDocxParserLimits } from './parser-docx-types.js';

const PARTS = {
  documentXml: 'word/document.xml',
  relsXml: 'word/_rels/document.xml.rels',
  coreXml: 'docProps/core.xml',
  stylesXml: 'word/styles.xml',
  numberingXml: 'word/numbering.xml',
} as const;

export type DocxZipParts = Partial<Record<keyof typeof PARTS, string>> & {
  readonly documentXml: string;
};

/** Cabecera de los contenedores OLE: DOCX cifrado con contraseña o `.doc` antiguo. */
const OLE_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0];

class DecompressionBudget {
  #used = 0;

  constructor(
    private readonly compressedBytes: number,
    private readonly limits: ResolvedDocxParserLimits,
  ) {}

  use(byteLength: number): void {
    this.#used += byteLength;
    const { maxUncompressedBytes, maxCompressionRatio } = this.limits;
    if (this.#used > this.compressedBytes * maxCompressionRatio) {
      throwDocxParseError(
        'compression_ratio_exceeded',
        `DOCX compression ratio exceeds maxCompressionRatio (${String(maxCompressionRatio)}).`,
      );
    }
    if (this.#used > maxUncompressedBytes) {
      throwDocxParseError(
        'max_uncompressed_bytes_exceeded',
        `DOCX contents exceed maxUncompressedBytes (${String(maxUncompressedBytes)}).`,
      );
    }
  }
}

function declaredSize(entry: JSZip.JSZipObject): number {
  const { _data: data } = entry as JSZip.JSZipObject & {
    readonly _data?: { readonly uncompressedSize?: number };
  };
  return data?.uncompressedSize ?? 0;
}

/** Descomprime por partes: el tamaño declarado en el ZIP puede ser falso. */
async function readEntry(
  entry: JSZip.JSZipObject,
  budget: DecompressionBudget,
): Promise<string> {
  const chunks: Uint8Array[] = [];
  // JSZip usa streams antiguos, que no se pueden recorrer directamente.
  const stream = new Readable().wrap(entry.nodeStream());
  for await (const chunk of stream) {
    const bytes = chunk as Uint8Array;
    budget.use(bytes.byteLength);
    chunks.push(bytes);
  }
  const bytes = Buffer.concat(chunks);
  const isUtf16 =
    (bytes[0] === 0xff && bytes[1] === 0xfe) ||
    (bytes[0] === 0xfe && bytes[1] === 0xff);
  return new TextDecoder(
    isUtf16 ? (bytes[0] === 0xff ? 'utf-16le' : 'utf-16be') : 'utf-8',
  ).decode(bytes);
}

export async function readDocxZipParts(
  bytes: Uint8Array,
  limits: ResolvedDocxParserLimits,
  signal: AbortSignal,
): Promise<DocxZipParts> {
  if (bytes.byteLength > limits.maxCompressedBytes) {
    throwDocxParseError(
      'max_compressed_bytes_exceeded',
      `DOCX size ${String(bytes.byteLength)} exceeds maxCompressedBytes (${String(limits.maxCompressedBytes)}).`,
    );
  }
  if (OLE_SIGNATURE.every((byte, index) => bytes[index] === byte)) {
    throwDocxParseError(
      'encrypted',
      'DOCX is password-protected or uses the legacy .doc format.',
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
  // Rechazo temprano por lo que declara todo el archivo, aunque no se lea.
  const declared = new DecompressionBudget(bytes.byteLength, limits);
  for (const entry of Object.values(zip.files)) {
    declared.use(declaredSize(entry));
  }

  const budget = new DecompressionBudget(bytes.byteLength, limits);
  const parts: Partial<Record<keyof typeof PARTS, string>> = {};
  for (const [key, path] of Object.entries(PARTS)) {
    signal.throwIfAborted();
    const entry = zip.file(path);
    if (entry !== null) {
      parts[key as keyof typeof PARTS] = await readEntry(entry, budget);
    }
  }
  const { documentXml } = parts;
  if (documentXml === undefined) {
    throwDocxParseError('corrupt', 'DOCX is missing word/document.xml.');
  }
  return { ...parts, documentXml };
}
