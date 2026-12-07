export interface DecodedText {
  readonly text: string;
  readonly encoding: string;
}

function hasUtf8Bom(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 3 &&
    bytes[0] === 0xef &&
    bytes[1] === 0xbb &&
    bytes[2] === 0xbf
  );
}

function hasUtf16LeBom(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe;
}

function hasUtf16BeBom(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff;
}

function decodeUtf8(bytes: Uint8Array): string | undefined {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

/** Detecta BOM y valida UTF-8; en caso contrario asume Latin-1. */
export function decodeFileBytes(bytes: Uint8Array): DecodedText {
  if (hasUtf8Bom(bytes)) {
    const text = new TextDecoder('utf-8').decode(bytes.subarray(3));
    return { text, encoding: 'utf-8-bom' };
  }
  if (hasUtf16LeBom(bytes)) {
    const text = new TextDecoder('utf-16le').decode(bytes.subarray(2));
    return { text, encoding: 'utf-16le' };
  }
  if (hasUtf16BeBom(bytes)) {
    const text = new TextDecoder('utf-16be').decode(bytes.subarray(2));
    return { text, encoding: 'utf-16be' };
  }
  const utf8 = decodeUtf8(bytes);
  if (utf8 !== undefined) {
    return { text: utf8, encoding: 'utf-8' };
  }
  return {
    text: new TextDecoder('latin1').decode(bytes),
    encoding: 'latin1',
  };
}
