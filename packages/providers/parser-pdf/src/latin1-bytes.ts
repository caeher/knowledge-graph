import type { ParseDocumentInput } from '@knowledge-graph/contracts';

/** Convierte contenido ISO-8859-1 (1 carácter = 1 byte) en {@link Uint8Array}. */
export function latin1StringToBytes(content: string): Uint8Array {
  const bytes = new Uint8Array(content.length);
  for (let index = 0; index < content.length; index += 1) {
    bytes[index] = content.charCodeAt(index) & 0xff;
  }
  return bytes;
}

export function bytesToLatin1String(bytes: Uint8Array): string {
  let result = '';
  for (let index = 0; index < bytes.length; index += 1) {
    result += String.fromCharCode(bytes[index]!);
  }
  return result;
}

/** Obtiene bytes binarios del documento cuando el origen es PDF u otro binario embebido en latin1. */
export function readBinaryDocumentBytes(input: ParseDocumentInput): Uint8Array {
  if (input.encoding === 'latin1' || input.encoding === 'binary') {
    return latin1StringToBytes(input.content);
  }
  if (
    input.encoding === undefined &&
    (input.mimeType?.toLowerCase().includes('pdf') === true ||
      input.fileExtension?.toLowerCase() === 'pdf' ||
      input.origin?.relativePath?.toLowerCase().endsWith('.pdf') === true)
  ) {
    return latin1StringToBytes(input.content);
  }
  return latin1StringToBytes(input.content);
}
