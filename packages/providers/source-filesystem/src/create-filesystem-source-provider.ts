import fs from 'node:fs';
import path from 'node:path';

import {
  assertNotCancelled,
  decodeDocumentBytes,
  KnowledgeGraphValidationError,
  mimeTypeFromPath,
  type ProcessingContext,
  type SourceDocumentPayload,
  type SourceListingEntry,
  type SourceProvider,
} from '@caeher/knowledge-graph-contracts';
import { sha256Hex } from '@caeher/knowledge-graph-graph-model';

import type { FilesystemSourceOptions } from './filesystem-source-types.js';
import {
  fileUriFromRelativePath,
  isPathInsideRoot,
  resolveRootDirectory,
  toPosixRelativePath,
} from './path-security.js';
import { walkFilesystem } from './walk-filesystem.js';

const DEFAULT_INCLUDE = ['**/*'] as const;
const PROVIDER_VERSION = '0.0.0';
const FALLBACK_MIME_TYPE = 'application/octet-stream';

function normalizePatterns(
  patterns: readonly string[] | undefined,
  fallback: readonly string[],
): readonly string[] {
  if (patterns === undefined || patterns.length === 0) {
    return fallback;
  }
  return patterns;
}

export function createFilesystemSourceProvider(
  options: FilesystemSourceOptions,
): SourceProvider {
  const root = resolveRootDirectory(options.rootDirectory);
  const include = normalizePatterns(options.include, DEFAULT_INCLUDE);
  const exclude = normalizePatterns(options.exclude, []);
  const respectGitignore = options.respectGitignore ?? true;
  const providerName = options.name ?? 'filesystem';

  const provider: SourceProvider = {
    name: providerName,
    version: PROVIDER_VERSION,
    kind: 'source',
    execution: 'local',
    capabilities: ['batch', 'incremental'],

    async *list(ctx: ProcessingContext): AsyncIterable<SourceListingEntry> {
      assertNotCancelled(ctx);
      const walked = walkFilesystem({
        root,
        include,
        exclude,
        respectGitignore,
        signal: ctx.signal,
      });

      for await (const file of walked) {
        const uri = fileUriFromRelativePath(file.relativePath);
        if (file.skipped !== undefined) {
          yield {
            locator: file.relativePath,
            uri,
            relativePath: file.relativePath,
            skipped: file.skipped,
          };
          continue;
        }
        yield {
          locator: file.relativePath,
          uri,
          relativePath: file.relativePath,
          mimeType: mimeTypeFromPath(file.relativePath) ?? FALLBACK_MIME_TYPE,
          byteLength: file.byteLength,
          modifiedAt: file.modifiedAt,
        };
      }
    },

    async read(
      entry: SourceListingEntry,
      ctx: ProcessingContext,
    ): Promise<SourceDocumentPayload> {
      assertNotCancelled(ctx);
      const absolutePath = resolveEntryAbsolutePath(root, entry.locator);
      await assertNoSymbolicLinks(root, absolutePath);
      const bytes = new Uint8Array(
        await fs.promises
          .readFile(absolutePath, { signal: ctx.signal })
          .catch((error: unknown) => {
            assertNotCancelled(ctx);
            throw error;
          }),
      );
      const relativePath =
        entry.relativePath ?? toPosixRelativePath(root, absolutePath);
      const mimeType =
        entry.mimeType ?? mimeTypeFromPath(relativePath) ?? FALLBACK_MIME_TYPE;
      const { content, encoding } = decodeDocumentBytes(bytes, { mimeType });
      const checksum = await sha256Hex(content);

      return {
        content,
        mimeType,
        byteLength: bytes.byteLength,
        checksum,
        modifiedAt: entry.modifiedAt,
        encoding,
        origin: {
          uri: entry.uri,
          relativePath,
          sourceProvider: providerName,
        },
        title: relativePath.split('/').pop() ?? relativePath,
      };
    },
  };

  return provider;
}

function resolveEntryAbsolutePath(root: string, locator: string): string {
  const normalized = locator.replaceAll('\\', '/');
  const absolute = path.resolve(root, normalized);
  if (!isPathInsideRoot(root, absolute)) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'locator',
        reason: 'Path escapes the configured root directory.',
      },
    ]);
  }
  return absolute;
}

/** Rechaza enlaces en cualquier tramo de la ruta, no solo en el archivo. */
async function assertNoSymbolicLinks(
  root: string,
  absolutePath: string,
): Promise<void> {
  const [realRoot, realPath] = await Promise.all([
    fs.promises.realpath(root),
    fs.promises.realpath(absolutePath),
  ]);
  const expected = path.join(realRoot, path.relative(root, absolutePath));
  const same =
    process.platform === 'win32'
      ? realPath.toLowerCase() === expected.toLowerCase()
      : realPath === expected;
  if (!same) {
    throw new KnowledgeGraphValidationError([
      { path: 'locator', reason: 'Symbolic links are not allowed.' },
    ]);
  }
}
