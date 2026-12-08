import {
  KnowledgeGraphProviderError,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import {
  assertSuccessfulResponse,
  ConditionalFetcher,
  parseJsonResponse,
  parseLinkHeaderNext,
} from '@caeher/knowledge-graph-provider-source-web';

import type { GithubSourceOptions } from './github-source-types.js';

const DEFAULT_API_BASE = 'https://api.github.com';
const PAGE_SIZE = 100;

export interface GithubTreeEntry {
  readonly path: string;
  readonly type: string;
  readonly sha: string;
  readonly size?: number | undefined;
}

/** Issue o discusión, con la forma común que se convierte en documento. */
export interface GithubThread {
  readonly kind: 'issue' | 'discussion';
  readonly number: number;
  readonly title: string;
  readonly body: string;
  readonly updatedAt: string;
}

interface IssueResponse {
  readonly number: number;
  readonly title: string;
  readonly body: string | null;
  readonly updated_at: string;
  readonly pull_request?: unknown;
}

type DiscussionNode = Omit<GithubThread, 'kind'>;

interface BlobResponse {
  readonly content?: string;
  readonly encoding?: string;
  readonly sha?: string;
}

const DISCUSSION_FIELDS = 'number title body updatedAt';

function toIssue(issue: IssueResponse): GithubThread {
  return {
    kind: 'issue',
    number: issue.number,
    title: issue.title,
    body: issue.body ?? '',
    updatedAt: issue.updated_at,
  };
}

export class GithubApi {
  readonly #options: GithubSourceOptions;
  readonly #fetcher: ConditionalFetcher;
  readonly #base: URL;
  readonly #repoPath: string;

  constructor(options: GithubSourceOptions) {
    this.#options = options;
    this.#fetcher = new ConditionalFetcher(options);
    const base = options.apiBaseUrl ?? DEFAULT_API_BASE;
    this.#base = new URL(base.endsWith('/') ? base : `${base}/`);
    this.#repoPath = `repos/${encodeURIComponent(options.owner)}/${encodeURIComponent(options.repo)}`;
  }

  /** Sitio web del repositorio; en GitHub Enterprise comparte host con la API. */
  get webUrl(): string {
    const origin =
      this.#base.hostname === 'api.github.com'
        ? 'https://github.com'
        : this.#base.origin;
    const { owner, repo } = this.#options;
    return `${origin}/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  }

  async #request(
    resource: string,
    url: URL,
    ctx: ProcessingContext,
    graphqlBody?: unknown,
  ) {
    const token = await this.#options.token?.resolve();
    const response = await this.#fetcher.fetch(
      {
        url: url.toString(),
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'knowledge-graph',
          'X-GitHub-Api-Version': '2022-11-28',
          ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }),
          ...(graphqlBody === undefined
            ? {}
            : { 'Content-Type': 'application/json' }),
        },
        ...(graphqlBody === undefined
          ? {}
          : { method: 'POST', body: JSON.stringify(graphqlBody) }),
      },
      ctx.signal,
    );
    assertSuccessfulResponse(response, resource);
    return { response, payload: parseJsonResponse(response, resource) };
  }

  #repoUrl(path: string, query: Readonly<Record<string, string>> = {}): URL {
    const url = new URL(`${this.#repoPath}/${path}`, this.#base);
    for (const [name, value] of Object.entries(query)) {
      url.searchParams.set(name, value);
    }
    return url;
  }

  async *listFiles(ctx: ProcessingContext): AsyncGenerator<GithubTreeEntry> {
    const tree = await this.#tree(this.#options.ref, true, ctx);
    if (!tree.truncated) {
      yield* tree.entries.filter((entry) => entry.type === 'blob');
      return;
    }
    // GitHub recorta los árboles muy grandes: se recorren directorio a directorio.
    yield* this.#walkTree(this.#options.ref, '', ctx);
  }

  async *#walkTree(
    treeish: string,
    prefix: string,
    ctx: ProcessingContext,
  ): AsyncGenerator<GithubTreeEntry> {
    const tree = await this.#tree(treeish, false, ctx);
    if (tree.truncated) {
      throw new KnowledgeGraphProviderError(
        'GitHub directory is too large to be listed completely.',
        { context: { path: prefix }, retryable: false },
      );
    }
    for (const entry of tree.entries) {
      const path = prefix + entry.path;
      if (entry.type === 'blob') {
        yield { ...entry, path };
      } else if (entry.type === 'tree') {
        yield* this.#walkTree(entry.sha, `${path}/`, ctx);
      }
    }
  }

  async #tree(treeish: string, recursive: boolean, ctx: ProcessingContext) {
    const { payload } = await this.#request(
      'GitHub tree',
      this.#repoUrl(
        `git/trees/${encodeURIComponent(treeish)}`,
        recursive ? { recursive: '1' } : {},
      ),
      ctx,
    );
    const body = payload as {
      readonly tree?: readonly GithubTreeEntry[];
      readonly truncated?: boolean;
    };
    return { entries: body.tree ?? [], truncated: body.truncated === true };
  }

  async readFile(path: string, ctx: ProcessingContext): Promise<Uint8Array> {
    const encodedPath = path.split('/').map(encodeURIComponent).join('/');
    const { payload } = await this.#request(
      'GitHub file',
      this.#repoUrl(`contents/${encodedPath}`, { ref: this.#options.ref }),
      ctx,
    );
    let blob = payload as BlobResponse;
    if (blob.encoding === 'none' && blob.sha !== undefined) {
      // A partir de 1 MB el contenido solo está disponible como blob.
      const result = await this.#request(
        'GitHub blob',
        this.#repoUrl(`git/blobs/${encodeURIComponent(blob.sha)}`),
        ctx,
      );
      blob = result.payload as BlobResponse;
    }
    if (blob.encoding !== 'base64' || typeof blob.content !== 'string') {
      throw new KnowledgeGraphProviderError(
        'GitHub returned a file without readable content.',
        { context: { path }, retryable: false },
      );
    }
    return new Uint8Array(Buffer.from(blob.content, 'base64'));
  }

  async *listIssues(ctx: ProcessingContext): AsyncGenerator<GithubThread> {
    let url: URL | undefined = this.#repoUrl('issues', {
      state: 'all',
      per_page: String(PAGE_SIZE),
    });
    while (url !== undefined) {
      const { payload, response } = await this.#request(
        'GitHub issues',
        url,
        ctx,
      );
      for (const issue of payload as readonly IssueResponse[]) {
        // La API de issues incluye también los pull requests.
        if (issue.pull_request === undefined) {
          yield toIssue(issue);
        }
      }
      const next = parseLinkHeaderNext(response.headers);
      const nextUrl: URL | undefined =
        next === undefined ? undefined : new URL(next, url);
      // El token solo se envía al origen configurado.
      url = nextUrl?.origin === this.#base.origin ? nextUrl : undefined;
    }
  }

  async readIssue(
    number: number,
    ctx: ProcessingContext,
  ): Promise<GithubThread> {
    const { payload } = await this.#request(
      'GitHub issue',
      this.#repoUrl(`issues/${String(number)}`),
      ctx,
    );
    return toIssue(payload as IssueResponse);
  }

  async *listDiscussions(ctx: ProcessingContext): AsyncGenerator<GithubThread> {
    let after: string | null = null;
    do {
      const {
        discussions,
      }: {
        discussions: {
          readonly nodes: readonly DiscussionNode[];
          readonly pageInfo: {
            readonly hasNextPage: boolean;
            readonly endCursor: string | null;
          };
        };
      } = await this.#graphql(
        '$after: String',
        `discussions(first: ${String(PAGE_SIZE)}, after: $after) {
          nodes { ${DISCUSSION_FIELDS} }
          pageInfo { hasNextPage endCursor }
        }`,
        { after },
        ctx,
      );
      for (const node of discussions.nodes) {
        yield { kind: 'discussion', ...node };
      }
      after = discussions.pageInfo.hasNextPage
        ? discussions.pageInfo.endCursor
        : null;
    } while (after !== null);
  }

  async readDiscussion(
    number: number,
    ctx: ProcessingContext,
  ): Promise<GithubThread> {
    const { discussion } = await this.#graphql<{ discussion: DiscussionNode }>(
      '$number: Int!',
      `discussion(number: $number) { ${DISCUSSION_FIELDS} }`,
      { number },
      ctx,
    );
    return { kind: 'discussion', ...discussion };
  }

  async #graphql<T>(
    parameter: string,
    selection: string,
    variables: Readonly<Record<string, unknown>>,
    ctx: ProcessingContext,
  ): Promise<T> {
    const { owner, repo } = this.#options;
    // GitHub Enterprise: REST en /api/v3 y GraphQL en /api/graphql.
    const url = new URL(
      this.#base.pathname.endsWith('/v3/') ? '../graphql' : 'graphql',
      this.#base,
    );
    const { payload } = await this.#request('GitHub discussions', url, ctx, {
      query: `query($owner: String!, $repo: String!, ${parameter}) {
        repository(owner: $owner, name: $repo) { ${selection} }
      }`,
      variables: { owner, repo, ...variables },
    });
    const { data, errors } = payload as {
      readonly data?: { readonly repository?: T | null } | null;
      readonly errors?: readonly { readonly message?: string }[];
    };
    const repository = data?.repository;
    // GraphQL responde 200 también cuando la consulta falla.
    if (
      (errors !== undefined && errors.length > 0) ||
      repository === undefined ||
      repository === null
    ) {
      throw new KnowledgeGraphProviderError(
        `GitHub discussions query failed: ${errors?.[0]?.message ?? 'repository not found'}.`,
        { retryable: false },
      );
    }
    return repository;
  }
}
