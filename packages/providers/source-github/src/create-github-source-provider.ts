import {
  assertNotCancelled,
  decodeDocumentBytes,
  mimeTypeFromPath,
  type ProcessingContext,
  type SourceDocumentPayload,
  type SourceListingEntry,
  type SourceProvider,
} from '@caeher/knowledge-graph-contracts';
import { createDocumentPayload } from '@caeher/knowledge-graph-provider-source-web';
import { minimatch } from 'minimatch';

import { GithubApi, type GithubThread } from './github-api.js';
import {
  decodeGithubLocator,
  type GithubDocumentLocator,
} from './github-locator.js';
import type { GithubSourceOptions } from './github-source-types.js';

const PROVIDER_VERSION = '0.0.0';

function threadPath(thread: Pick<GithubThread, 'kind' | 'number'>): string {
  return `${thread.kind}s/${String(thread.number)}`;
}

export function createGithubSourceProvider(
  options: GithubSourceOptions,
): SourceProvider {
  const providerName = options.name ?? 'github';
  const api = new GithubApi(options);
  const patterns = options.paths ?? [];
  /** El listado ya trae el texto de issues y discusiones. */
  const threads = new Map<string, GithubThread>();

  function fileUri(path: string): string {
    const encode = (value: string) =>
      value.split('/').map(encodeURIComponent).join('/');
    return `${api.webUrl}/blob/${encode(options.ref)}/${encode(path)}`;
  }

  async function* listThreads(
    source: AsyncIterable<GithubThread>,
  ): AsyncGenerator<SourceListingEntry> {
    for await (const thread of source) {
      const path = threadPath(thread);
      threads.set(path, thread);
      const locator: GithubDocumentLocator = {
        kind: thread.kind,
        number: thread.number,
      };
      yield {
        locator: JSON.stringify(locator),
        uri: `${api.webUrl}/${path}`,
        relativePath: path,
        mimeType: 'text/markdown',
        modifiedAt: thread.updatedAt,
      };
    }
  }

  return {
    name: providerName,
    version: PROVIDER_VERSION,
    kind: 'source',
    execution: 'remote',
    capabilities: ['batch', 'incremental', 'remote'],

    async *list(ctx: ProcessingContext): AsyncIterable<SourceListingEntry> {
      assertNotCancelled(ctx);
      threads.clear();
      for await (const { path, sha, size } of api.listFiles(ctx)) {
        if (
          patterns.length > 0 &&
          !patterns.some((pattern) => minimatch(path, pattern, { dot: true }))
        ) {
          continue;
        }
        const locator: GithubDocumentLocator = { kind: 'file', path, sha };
        yield {
          locator: JSON.stringify(locator),
          uri: fileUri(path),
          relativePath: path,
          mimeType: mimeTypeFromPath(path) ?? 'text/plain',
          byteLength: size,
        };
      }
      if (options.includeIssues === true) {
        yield* listThreads(api.listIssues(ctx));
      }
      if (options.includeDiscussions === true) {
        yield* listThreads(api.listDiscussions(ctx));
      }
    },

    async read(
      entry: SourceListingEntry,
      ctx: ProcessingContext,
    ): Promise<SourceDocumentPayload> {
      assertNotCancelled(ctx);
      const locator = decodeGithubLocator(entry.locator);
      if (locator.kind === 'file') {
        const { path } = locator;
        const bytes = await api.readFile(path, ctx);
        const mimeType = mimeTypeFromPath(path) ?? 'text/plain';
        return createDocumentPayload({
          ...decodeDocumentBytes(bytes, { mimeType }),
          mimeType,
          byteLength: bytes.byteLength,
          origin: {
            uri: fileUri(path),
            relativePath: path,
            sourceProvider: providerName,
          },
          title: path.slice(path.lastIndexOf('/') + 1),
        });
      }

      const path = threadPath(locator);
      const thread =
        threads.get(path) ??
        (locator.kind === 'issue'
          ? await api.readIssue(locator.number, ctx)
          : await api.readDiscussion(locator.number, ctx));
      return createDocumentPayload({
        content: `# ${thread.title}\n\n${thread.body}`,
        mimeType: 'text/markdown',
        modifiedAt: thread.updatedAt,
        origin: {
          uri: `${api.webUrl}/${path}`,
          relativePath: path,
          sourceProvider: providerName,
        },
        title: thread.title,
      });
    },
  };
}
