export type GithubDocumentKind = 'file' | 'issue' | 'discussion';

export interface GithubDocumentLocator {
  readonly kind: GithubDocumentKind;
  readonly owner: string;
  readonly repo: string;
  readonly ref: string;
  readonly path: string;
  readonly sha?: string | undefined;
  readonly etag?: string | undefined;
  readonly lastModified?: string | undefined;
}

export function encodeGithubLocator(locator: GithubDocumentLocator): string {
  return JSON.stringify(locator);
}

export function decodeGithubLocator(raw: string): GithubDocumentLocator {
  const parsed = JSON.parse(raw) as GithubDocumentLocator;
  if (
    parsed.kind !== 'file' &&
    parsed.kind !== 'issue' &&
    parsed.kind !== 'discussion'
  ) {
    throw new Error('Invalid GitHub document locator.');
  }
  return parsed;
}
