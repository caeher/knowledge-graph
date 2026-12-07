export interface HttpApiDocumentLocator {
  readonly kind: 'http-api';
  readonly page: number;
  readonly url: string;
  readonly documentIndex: number;
  readonly etag?: string | undefined;
  readonly lastModified?: string | undefined;
}

export function encodeHttpApiLocator(locator: HttpApiDocumentLocator): string {
  return JSON.stringify(locator);
}

export function decodeHttpApiLocator(raw: string): HttpApiDocumentLocator {
  const parsed = JSON.parse(raw) as HttpApiDocumentLocator;
  if (
    parsed.kind !== 'http-api' ||
    typeof parsed.url !== 'string' ||
    typeof parsed.page !== 'number' ||
    typeof parsed.documentIndex !== 'number'
  ) {
    throw new Error('Invalid HTTP API document locator.');
  }
  return parsed;
}
