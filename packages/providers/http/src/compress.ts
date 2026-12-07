import { gunzipSync, gzipSync } from 'node:zlib';

export function maybeCompressRequestBody(
  body: string,
  compress: boolean,
): { body: string | Uint8Array; encoding: string | undefined } {
  if (!compress) {
    return { body, encoding: undefined };
  }
  return { body: gzipSync(Buffer.from(body, 'utf8')), encoding: 'gzip' };
}

export function decodeResponseBody(
  buffer: ArrayBuffer,
  encoding: string | null,
): string {
  if (encoding === null || encoding === '' || encoding === 'identity') {
    return Buffer.from(buffer).toString('utf8');
  }
  if (encoding !== 'gzip') {
    return Buffer.from(buffer).toString('utf8');
  }
  return gunzipSync(Buffer.from(buffer)).toString('utf8');
}
