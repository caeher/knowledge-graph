import { decodeLocator } from './web-locator.js';

export interface HttpApiDocumentLocator {
  readonly kind: 'http-api';
  readonly page: number;
  readonly url: string;
}

export function decodeHttpApiLocator(raw: string): HttpApiDocumentLocator {
  return decodeLocator<HttpApiDocumentLocator>(
    raw,
    (value) =>
      value.kind === 'http-api' &&
      typeof value.url === 'string' &&
      typeof value.page === 'number',
  );
}
