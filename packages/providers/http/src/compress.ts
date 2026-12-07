import { gunzipSync, gzipSync } from 'node:zlib';

const MAX_DECOMPRESSED_BYTES = 256 * 1024 * 1024;

export function compressBody(body: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(gzipSync(body));
}

/**
 * `fetch` descomprime la respuesta pero conserva `content-encoding`, así que solo los
 * propios bytes indican si un `fetch` inyectado la entregó comprimida.
 */
export function decodeBody(bytes: Uint8Array): string {
  const isGzip = bytes[0] === 0x1f && bytes[1] === 0x8b;
  return new TextDecoder().decode(
    isGzip
      ? gunzipSync(bytes, { maxOutputLength: MAX_DECOMPRESSED_BYTES })
      : bytes,
  );
}
