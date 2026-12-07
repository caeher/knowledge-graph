/** Convierte contenido binario (1 carácter = 1 byte) en {@link Uint8Array}. */
export function latin1StringToBytes(content: string): Uint8Array {
  const bytes = new Uint8Array(content.length);
  for (let index = 0; index < content.length; index += 1) {
    bytes[index] = content.charCodeAt(index) & 0xff;
  }
  return bytes;
}

export function bytesToLatin1String(bytes: Uint8Array): string {
  let result = '';
  for (const byte of bytes) {
    result += String.fromCharCode(byte);
  }
  return result;
}
