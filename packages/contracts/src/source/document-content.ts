const MIME_BY_EXTENSION: Readonly<Record<string, string>> = {
  md: 'text/markdown',
  markdown: 'text/markdown',
  txt: 'text/plain',
  text: 'text/plain',
  plain: 'text/plain',
  code: 'text/plain',
  csv: 'text/csv',
  json: 'application/json',
  yaml: 'text/yaml',
  yml: 'text/yaml',
  html: 'text/html',
  htm: 'text/html',
  xhtml: 'application/xhtml+xml',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

/**
 * Tipo MIME a partir del atajo de ingesta (`markdown`) o de un tipo MIME explícito.
 * Si no se reconoce, se usa `text/plain`.
 */
export function mimeTypeFromIngestType(type: string): string {
  const normalized = type.trim().toLowerCase();
  if (normalized.includes('/')) {
    const base = normalized.split(';', 1)[0]?.trim();
    return base === undefined || base.length === 0 ? 'text/plain' : base;
  }
  const withoutDot = normalized.startsWith('.')
    ? normalized.slice(1)
    : normalized;
  return MIME_BY_EXTENSION[withoutDot] ?? 'text/plain';
}

/** Tipo MIME según la extensión, o `undefined` si no se reconoce. */
export function mimeTypeFromPath(path: string): string | undefined {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  const extension = name.slice(dot + 1).toLowerCase();
  return dot >= 0 && Object.hasOwn(MIME_BY_EXTENSION, extension)
    ? MIME_BY_EXTENSION[extension]
    : undefined;
}

export interface DecodedDocumentContent {
  readonly content: string;
  /** `binary` indica que cada carácter de `content` es un byte del original. */
  readonly encoding: string;
}

const BINARY_MIME =
  /^(?:image|audio|video|font)\/(?!svg)|^application\/(?:pdf|zip|gzip|vnd\.openxmlformats-.*)$/i;

function decode(
  bytes: Uint8Array,
  encoding: string,
  fatal: boolean,
): string | undefined {
  try {
    return new TextDecoder(encoding, { fatal }).decode(bytes);
  } catch {
    return undefined;
  }
}

function toBinaryString(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 8_192) {
    parts.push(String.fromCharCode(...bytes.subarray(offset, offset + 8_192)));
  }
  return parts.join('');
}

/**
 * Convierte los bytes de un documento en texto. Los formatos binarios se conservan
 * byte a byte, para que su parser pueda reconstruirlos.
 */
export function decodeDocumentBytes(
  bytes: Uint8Array,
  hints: {
    readonly mimeType?: string | undefined;
    readonly charset?: string | undefined;
  } = {},
): DecodedDocumentContent {
  const binary = () => ({
    content: toBinaryString(bytes),
    encoding: 'binary',
  });
  if (hints.mimeType !== undefined && BINARY_MIME.test(hints.mimeType)) {
    return binary();
  }
  const [first, second, third] = bytes;
  // `TextDecoder` descarta la marca de orden de bytes.
  if (first === 0xef && second === 0xbb && third === 0xbf) {
    return {
      content: decode(bytes, 'utf-8', false) ?? '',
      encoding: 'utf-8-bom',
    };
  }
  if (first === 0xff && second === 0xfe) {
    return {
      content: decode(bytes, 'utf-16le', false) ?? '',
      encoding: 'utf-16le',
    };
  }
  if (first === 0xfe && second === 0xff) {
    return {
      content: decode(bytes, 'utf-16be', false) ?? '',
      encoding: 'utf-16be',
    };
  }
  if (hints.charset !== undefined) {
    const declared = decode(bytes, hints.charset, true);
    if (declared !== undefined) {
      return { content: declared, encoding: hints.charset.toLowerCase() };
    }
  }
  if (bytes.subarray(0, 8_192).includes(0)) {
    return binary();
  }
  const utf8 = decode(bytes, 'utf-8', true);
  if (utf8 !== undefined) {
    return { content: utf8, encoding: 'utf-8' };
  }
  return {
    content: decode(bytes, 'windows-1252', false) ?? '',
    encoding: 'windows-1252',
  };
}
