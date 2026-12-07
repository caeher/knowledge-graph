import type { ParseDocumentInput } from '@knowledge-graph/contracts';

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

export function readBinaryDocumentBytes(input: ParseDocumentInput): Uint8Array {
  if (input.encoding === 'latin1' || input.encoding === 'binary') {
    return latin1StringToBytes(input.content);
  }
  if (
    input.mimeType
      ?.toLowerCase()
      .includes(
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ) === true ||
    input.fileExtension?.toLowerCase() === 'docx' ||
    input.origin?.relativePath?.toLowerCase().endsWith('.docx') === true
  ) {
    return latin1StringToBytes(input.content);
  }
  return latin1StringToBytes(input.content);
}
