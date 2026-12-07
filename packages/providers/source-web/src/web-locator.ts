export interface WebDocumentLocator {
  readonly kind: 'web';
  readonly url: string;
  readonly etag?: string | undefined;
  readonly lastModified?: string | undefined;
}

export function encodeWebLocator(locator: WebDocumentLocator): string {
  return JSON.stringify(locator);
}

export function decodeWebLocator(raw: string): WebDocumentLocator {
  const parsed = JSON.parse(raw) as WebDocumentLocator;
  if (parsed.kind !== 'web' || typeof parsed.url !== 'string') {
    throw new Error('Invalid web document locator.');
  }
  return parsed;
}
