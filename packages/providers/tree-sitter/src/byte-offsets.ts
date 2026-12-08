/**
 * Tree-sitter indexa en bytes UTF-8; {@link SourceTextRange} usa unidades UTF-16.
 */
export function createByteToCharOffset(
  text: string,
): (byteOffset: number) => number {
  const bytes = new TextEncoder().encode(text);
  const table = new Uint32Array(bytes.length + 1);
  let charIndex = 0;
  let index = 0;
  table[0] = 0;
  while (index < bytes.length) {
    const lead = bytes[index] ?? 0;
    let width = 1;
    if (lead >= 0xf0) {
      width = 4;
    } else if (lead >= 0xe0) {
      width = 3;
    } else if (lead >= 0xc0) {
      width = 2;
    }
    const decoded = new TextDecoder('utf-8', { fatal: false }).decode(
      bytes.subarray(index, index + width),
    );
    charIndex += decoded.length;
    for (let offset = 1; offset <= width; offset += 1) {
      const at = index + offset;
      if (at <= bytes.length) {
        table[at] = charIndex;
      }
    }
    index += width;
  }
  table[bytes.length] = text.length;

  return (byteOffset: number): number => {
    if (byteOffset <= 0) {
      return 0;
    }
    if (byteOffset >= bytes.length) {
      return text.length;
    }
    return table[byteOffset] ?? text.length;
  };
}
