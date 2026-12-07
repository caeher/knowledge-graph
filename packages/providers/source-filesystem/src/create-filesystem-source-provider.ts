import fs from 'node:fs';
import path from 'node:path';

import {
  KnowledgeGraphValidationError,
  type ProcessingContext,
  type SourceDocumentPayload,
  type SourceListingEntry,
  type SourceProvider,
} from '@knowledge-graph/contracts';
import { sha256Hex } from '@knowledge-graph/graph-model';
import ignore from 'ignore';

import { decodeFileBytes } from './detect-encoding.js';
import type { FilesystemSourceOptions } from './filesystem-source-types.js';
import { mimeTypeFromRelativePath } from './mime-from-path.js';
import {
  fileUriFromRelativePath,
  isPathInsideRoot,
  resolveRootDirectory,
  toPosixRelativePath,
} from './path-security.js';
import { walkFilesystem } from './walk-filesystem.js';

const DEFAULT_INCLUDE = ['**/*'] as const;
const PROVIDER_VERSION = '0.0.0';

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
      void ctx;
      const gitignore = ignore();
      const walked = walkFilesystem({
        root,
        include,
        exclude,
        gitignore,
        respectGitignore,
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
          mimeType: mimeTypeFromRelativePath(file.relativePath),
          byteLength: file.byteLength,
          modifiedAt: file.modifiedAt,
        };
      }
    },

    async read(
      entry: SourceListingEntry,
      ctx: ProcessingContext,
    ): Promise<SourceDocumentPayload> {
      void ctx;
      const absolutePath = resolveEntryAbsolutePath(root, entry.locator);

      const lstat = await fs.promises.lstat(absolutePath);
      if (lstat.isSymbolicLink()) {
        throw new KnowledgeGraphValidationError([
          {
            path: 'locator',
            reason: 'Symbolic links are not allowed.',
          },
        ]);
      }
      if (!isPathInsideRoot(root, absolutePath)) {
        throw new KnowledgeGraphValidationError([
          {
            path: 'locator',
            reason: 'Path escapes the configured root directory.',
          },
        ]);
      }

      const bytes = new Uint8Array(await fs.promises.readFile(absolutePath));
      const { text, encoding } = decodeFileBytes(bytes);
      const checksum = await sha256Hex(text);
      const relativePath =
        entry.relativePath ?? toPosixRelativePath(root, absolutePath);

      return {
        content: text,
        mimeType: entry.mimeType ?? mimeTypeFromRelativePath(relativePath),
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
