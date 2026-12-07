import {
  type ProcessingContext,
  type SourceDocumentPayload,
  type SourceListingEntry,
  type SourceProvider,
} from '@knowledge-graph/contracts';
import { sha256Hex } from '@knowledge-graph/graph-model';
import { safeFetch } from '@knowledge-graph/provider-source-web';
import { minimatch } from 'minimatch';

import {
  decodeGithubLocator,
  encodeGithubLocator,
  type GithubDocumentLocator,
} from './github-locator.js';
import type { GithubSourceOptions } from './github-source-types.js';
import { authorizationHeader, resolveOptionalToken } from './resolve-token.js';

const PROVIDER_VERSION = '0.0.0';
const DEFAULT_API_BASE = 'https://api.github.com';

interface GithubTreeEntry {
  readonly path?: string;
  readonly type?: string;
  readonly sha?: string;
}

interface GithubFileResponse {
  readonly content?: string;
  readonly encoding?: string;
  readonly sha?: string;
}

interface GithubIssue {
  readonly number: number;
  readonly title: string;
  readonly body: string | null;
  readonly updated_at: string;
}

interface GithubDiscussionNode {
  readonly title: string;
  readonly body: string;
  readonly updatedAt: string;
}

function apiUrl(base: string, pathname: string): string {
  return new URL(pathname, base.endsWith('/') ? base : `${base}/`).toString();
}

function decodeBase64Content(content: string): string {
  return Buffer.from(content.replace(/\n/g, ''), 'base64').toString('utf8');
}

function pathMatches(path: string, patterns: readonly string[]): boolean {
  if (patterns.length === 0) {
    return true;
  }
  return patterns.some((pattern) => minimatch(path, pattern, { dot: true }));
}

export function createGithubSourceProvider(
  options: GithubSourceOptions,
): SourceProvider {
  const providerName = options.name ?? 'github';
  const apiBase = options.apiBaseUrl ?? DEFAULT_API_BASE;
  const pathPatterns = options.paths ?? ['**/*'];
  const contentCache = new Map<string, SourceDocumentPayload>();
  const conditionalCache = new Map<
    string,
    { etag?: string; lastModified?: string }
  >();

  async function githubFetch(
    pathname: string,
    ctx: ProcessingContext,
    init?: {
      readonly method?: string;
      readonly ifNoneMatch?: string;
      readonly ifModifiedSince?: string;
    },
  ) {
    const token = await resolveOptionalToken(options.token);
    return safeFetch(
      {
        url: apiUrl(apiBase, pathname),
        method: init?.method ?? 'GET',
        headers: {
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          ...authorizationHeader(token),
        },
        ...(init?.ifNoneMatch !== undefined
          ? { ifNoneMatch: init.ifNoneMatch }
          : {}),
        ...(init?.ifModifiedSince !== undefined
          ? { ifModifiedSince: init.ifModifiedSince }
          : {}),
      },
      {
        fetch: options.fetch,
        signal: ctx.signal,
        allowPrivateAddresses: options.allowPrivateAddresses,
      },
    );
  }

  async function listRepositoryFiles(
    ctx: ProcessingContext,
  ): Promise<GithubDocumentLocator[]> {
    const treePath = `repos/${options.owner}/${options.repo}/git/trees/${encodeURIComponent(options.ref)}?recursive=1`;
    const response = await githubFetch(treePath, ctx);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(
        `GitHub tree request failed with status ${String(response.status)}.`,
      );
    }
    const body = JSON.parse(response.body) as { tree?: GithubTreeEntry[] };
    const tree = body.tree ?? [];
    const locators: GithubDocumentLocator[] = [];
    for (const entry of tree) {
      if (entry.type !== 'blob' || entry.path === undefined) {
        continue;
      }
      if (!pathMatches(entry.path, pathPatterns)) {
        continue;
      }
      locators.push({
        kind: 'file',
        owner: options.owner,
        repo: options.repo,
        ref: options.ref,
        path: entry.path,
        ...(entry.sha !== undefined ? { sha: entry.sha } : {}),
      });
    }
    return locators;
  }

  async function listIssues(
    ctx: ProcessingContext,
  ): Promise<GithubDocumentLocator[]> {
    const issuesPath = `repos/${options.owner}/${options.repo}/issues?state=all&per_page=100`;
    const response = await githubFetch(issuesPath, ctx);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(
        `GitHub issues request failed with status ${String(response.status)}.`,
      );
    }
    const issues = JSON.parse(response.body) as GithubIssue[];
    return issues.map((issue) => ({
      kind: 'issue',
      owner: options.owner,
      repo: options.repo,
      ref: options.ref,
      path: `issues/${String(issue.number)}`,
      ...(response.etag !== undefined ? { etag: response.etag } : {}),
      ...(response.lastModified !== undefined
        ? { lastModified: response.lastModified }
        : {}),
    }));
  }

  async function listDiscussions(
    ctx: ProcessingContext,
  ): Promise<GithubDocumentLocator[]> {
    const token = await resolveOptionalToken(options.token);
    const graphqlBase = apiBase.includes('api.github.com')
      ? 'https://api.github.com/graphql'
      : apiUrl(apiBase, 'graphql');
    const query = `
      query($owner: String!, $repo: String!) {
        repository(owner: $owner, name: $repo) {
          discussions(first: 50) {
            nodes { title body updatedAt }
          }
        }
      }`;
    const response = await safeFetch(
      {
        url: graphqlBase,
        method: 'POST',
        headers: {
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          ...authorizationHeader(token),
        },
        body: JSON.stringify({
          query,
          variables: { owner: options.owner, repo: options.repo },
        }),
      },
      {
        fetch: options.fetch,
        signal: ctx.signal,
        allowPrivateAddresses: options.allowPrivateAddresses,
      },
    );
    if (response.status < 200 || response.status >= 300) {
      throw new Error(
        `GitHub discussions request failed with status ${String(response.status)}.`,
      );
    }
    const payload = JSON.parse(response.body) as {
      data?: {
        repository?: {
          discussions?: { nodes?: GithubDiscussionNode[] };
        };
      };
    };
    const nodes = payload.data?.repository?.discussions?.nodes ?? [];
    return nodes.map((node, index) => ({
      kind: 'discussion',
      owner: options.owner,
      repo: options.repo,
      ref: options.ref,
      path: `discussions/${String(index + 1)}`,
      ...(response.etag !== undefined ? { etag: response.etag } : {}),
      ...(response.lastModified !== undefined
        ? { lastModified: response.lastModified }
        : {}),
    }));
  }

  async function collectLocators(
    ctx: ProcessingContext,
  ): Promise<GithubDocumentLocator[]> {
    const locators = await listRepositoryFiles(ctx);
    if (options.includeIssues === true) {
      locators.push(...(await listIssues(ctx)));
    }
    if (options.includeDiscussions === true) {
      locators.push(...(await listDiscussions(ctx)));
    }
    return locators;
  }

  function listingUri(locator: GithubDocumentLocator): string {
    return `https://github.com/${locator.owner}/${locator.repo}/blob/${locator.ref}/${locator.path}`;
  }

  const provider: SourceProvider = {
    name: providerName,
    version: PROVIDER_VERSION,
    kind: 'source',
    execution: 'remote',
    capabilities: ['batch', 'incremental', 'remote'],

    async *list(ctx: ProcessingContext): AsyncIterable<SourceListingEntry> {
      const locators = await collectLocators(ctx);
      for (const locator of locators) {
        const uri = listingUri(locator);
        const cached = contentCache.get(uri);
        const conditional = conditionalCache.get(uri);
        yield {
          locator: encodeGithubLocator({
            ...locator,
            ...(conditional?.etag !== undefined
              ? { etag: conditional.etag }
              : {}),
            ...(conditional?.lastModified !== undefined
              ? { lastModified: conditional.lastModified }
              : {}),
          }),
          uri,
          relativePath: locator.path,
          mimeType:
            locator.kind === 'file' && locator.path.endsWith('.md')
              ? 'text/markdown'
              : 'text/plain',
          ...(cached?.checksum !== undefined
            ? { checksum: cached.checksum }
            : {}),
          ...(cached?.modifiedAt !== undefined
            ? { modifiedAt: cached.modifiedAt }
            : {}),
        };
      }
    },

    async read(
      entry: SourceListingEntry,
      ctx: ProcessingContext,
    ): Promise<SourceDocumentPayload> {
      const locator = decodeGithubLocator(entry.locator);
      const uri = listingUri(locator);

      const payload = await readGithubDocument(locator, ctx, {
        ...(locator.etag !== undefined ? { ifNoneMatch: locator.etag } : {}),
        ...(locator.lastModified !== undefined
          ? { ifModifiedSince: locator.lastModified }
          : {}),
      });

      contentCache.set(uri, payload.document);
      conditionalCache.set(uri, {
        ...(payload.etag !== undefined ? { etag: payload.etag } : {}),
        ...(payload.lastModified !== undefined
          ? { lastModified: payload.lastModified }
          : {}),
      });
      return payload.document;
    },
  };

  async function readGithubDocument(
    locator: GithubDocumentLocator,
    ctx: ProcessingContext,
    conditional: {
      ifNoneMatch?: string;
      ifModifiedSince?: string;
    },
  ): Promise<{
    document: SourceDocumentPayload;
    etag?: string;
    lastModified?: string;
  }> {
    switch (locator.kind) {
      case 'file': {
        const filePath = `repos/${locator.owner}/${locator.repo}/contents/${locator.path}?ref=${encodeURIComponent(locator.ref)}`;
        const response = await githubFetch(filePath, ctx, conditional);
        if (response.status === 304) {
          const cached = contentCache.get(listingUri(locator));
          if (cached !== undefined) {
            return { document: cached };
          }
        }
        if (response.status < 200 || response.status >= 300) {
          throw new Error(
            `GitHub file request failed with status ${String(response.status)}.`,
          );
        }
        const body = JSON.parse(response.body) as GithubFileResponse;
        const content =
          body.encoding === 'base64' && body.content !== undefined
            ? decodeBase64Content(body.content)
            : '';
        const checksum = await sha256Hex(content);
        return {
          document: {
            content,
            mimeType: locator.path.endsWith('.md')
              ? 'text/markdown'
              : 'text/plain',
            byteLength: Buffer.byteLength(content, 'utf8'),
            checksum,
            encoding: 'utf-8',
            origin: {
              uri: listingUri(locator),
              relativePath: locator.path,
              sourceProvider: providerName,
            },
            title: locator.path.split('/').pop() ?? locator.path,
          },
          ...(response.etag !== undefined ? { etag: response.etag } : {}),
          ...(response.lastModified !== undefined
            ? { lastModified: response.lastModified }
            : {}),
        };
      }
      case 'issue': {
        const issueNumber = locator.path.replace('issues/', '');
        const issuePath = `repos/${locator.owner}/${locator.repo}/issues/${issueNumber}`;
        const response = await githubFetch(issuePath, ctx, conditional);
        if (response.status === 304) {
          const cached = contentCache.get(listingUri(locator));
          if (cached !== undefined) {
            return { document: cached };
          }
        }
        const issue = JSON.parse(response.body) as GithubIssue;
        const content = `# ${issue.title}\n\n${issue.body ?? ''}`;
        const checksum = await sha256Hex(content);
        return {
          document: {
            content,
            mimeType: 'text/markdown',
            byteLength: Buffer.byteLength(content, 'utf8'),
            checksum,
            modifiedAt: issue.updated_at,
            encoding: 'utf-8',
            origin: {
              uri: listingUri(locator),
              relativePath: locator.path,
              sourceProvider: providerName,
            },
            title: issue.title,
          },
          ...(response.etag !== undefined ? { etag: response.etag } : {}),
          ...(response.lastModified !== undefined
            ? { lastModified: response.lastModified }
            : {}),
        };
      }
      case 'discussion': {
        const discussions = await listDiscussions(ctx);
        const index = Number.parseInt(
          locator.path.replace('discussions/', ''),
          10,
        );
        const selected = discussions[index - 1];
        if (selected === undefined) {
          throw new Error('Discussion not found for locator.');
        }
        const nodes = await fetchDiscussionNodes(ctx);
        const node = nodes[index - 1];
        if (node === undefined) {
          throw new Error('Discussion body not found.');
        }
        const content = `# ${node.title}\n\n${node.body}`;
        const checksum = await sha256Hex(content);
        return {
          document: {
            content,
            mimeType: 'text/markdown',
            byteLength: Buffer.byteLength(content, 'utf8'),
            checksum,
            modifiedAt: node.updatedAt,
            encoding: 'utf-8',
            origin: {
              uri: listingUri(locator),
              relativePath: locator.path,
              sourceProvider: providerName,
            },
            title: node.title,
          },
        };
      }
      default: {
        const _exhaustive: never = locator.kind;
        return _exhaustive;
      }
    }
  }

  async function fetchDiscussionNodes(
    ctx: ProcessingContext,
  ): Promise<GithubDiscussionNode[]> {
    const token = await resolveOptionalToken(options.token);
    const graphqlBase = apiBase.includes('api.github.com')
      ? 'https://api.github.com/graphql'
      : apiUrl(apiBase, 'graphql');
    const response = await safeFetch(
      {
        url: graphqlBase,
        method: 'POST',
        headers: {
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          ...authorizationHeader(token),
        },
        body: JSON.stringify({
          query: `
            query($owner: String!, $repo: String!) {
              repository(owner: $owner, name: $repo) {
                discussions(first: 50) { nodes { title body updatedAt } }
              }
            }`,
          variables: { owner: options.owner, repo: options.repo },
        }),
      },
      {
        fetch: options.fetch,
        signal: ctx.signal,
        allowPrivateAddresses: options.allowPrivateAddresses,
      },
    );
    const payload = JSON.parse(response.body) as {
      data?: {
        repository?: {
          discussions?: { nodes?: GithubDiscussionNode[] };
        };
      };
    };
    return payload.data?.repository?.discussions?.nodes ?? [];
  }

  return provider;
}
