import { decodeLocator } from '@caeher/knowledge-graph-provider-source-web';

/** El repositorio lo fija el provider: un localizador no puede apuntar a otro. */
export type GithubDocumentLocator =
  | {
      readonly kind: 'file';
      readonly path: string;
      readonly sha?: string | undefined;
    }
  | { readonly kind: 'issue' | 'discussion'; readonly number: number };

export function decodeGithubLocator(raw: string): GithubDocumentLocator {
  return decodeLocator<{ kind: string; path: string; number: number }>(
    raw,
    (value) =>
      value.kind === 'file'
        ? typeof value.path === 'string'
        : (value.kind === 'issue' || value.kind === 'discussion') &&
          Number.isSafeInteger(value.number),
  ) as GithubDocumentLocator;
}
