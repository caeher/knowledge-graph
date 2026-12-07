const textEncoder = new TextEncoder();

/**
 * SHA-256 en hexadecimal minúsculas vía Web Crypto (`globalThis.crypto.subtle`),
 * disponible en navegadores modernos y Node.js 20+ sin importar `node:crypto`.
 */
export async function sha256Hex(input: string): Promise<string> {
  const bytes = textEncoder.encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const view = new Uint8Array(digest);
  let hex = '';
  for (const byte of view) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}
