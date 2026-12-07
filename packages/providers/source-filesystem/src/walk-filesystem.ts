import fs from 'node:fs';
import path from 'node:path';

import type { Ignore } from 'ignore';

import { shouldIncludeFile } from './match-path.js';
import { isPathInsideRoot, toPosixRelativePath } from './path-security.js';

export interface WalkFilesystemOptions {
  readonly root: string;
  readonly include: readonly string[];
  readonly exclude: readonly string[];
  readonly gitignore: Ignore;
  readonly respectGitignore: boolean;
}

export interface WalkedFile {
  readonly relativePath: string;
  readonly absolutePath?: string | undefined;
  readonly byteLength?: number | undefined;
  readonly modifiedAt?: string | undefined;
  readonly skipped?: { readonly reason: string } | undefined;
}

async function loadGitignoreForDirectory(
  directory: string,
  ig: Ignore,
): Promise<void> {
  const gitignorePath = path.join(directory, '.gitignore');
  try {
    const contents = await fs.promises.readFile(gitignorePath, 'utf8');
    ig.add(contents);
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as NodeJS.ErrnoException).code === 'ENOENT'
    ) {
      return;
    }
    throw error;
  }
}

async function* walkDirectory(
  options: WalkFilesystemOptions,
  directory: string,
): AsyncGenerator<WalkedFile> {
  if (!isPathInsideRoot(options.root, directory)) {
    return;
  }

  if (options.respectGitignore) {
    await loadGitignoreForDirectory(directory, options.gitignore);
  }

  const entries = await fs.promises.readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const absolutePath = path.join(directory, entry.name);
    if (!isPathInsideRoot(options.root, absolutePath)) {
      continue;
    }

    const relativePath = toPosixRelativePath(options.root, absolutePath);

    if (entry.isSymbolicLink()) {
      yield {
        relativePath,
        skipped: { reason: 'Symbolic links are not allowed.' },
      };
      continue;
    }

    if (options.respectGitignore && options.gitignore.ignores(relativePath)) {
      continue;
    }

    if (entry.isDirectory()) {
      yield* walkDirectory(options, absolutePath);
      continue;
    }

    if (!entry.isFile()) {
      continue;
    }

    if (!shouldIncludeFile(relativePath, options.include, options.exclude)) {
      continue;
    }

    const stat = await fs.promises.stat(absolutePath);
    if (stat.isSymbolicLink()) {
      yield {
        relativePath,
        skipped: { reason: 'Symbolic links are not allowed.' },
      };
      continue;
    }

    yield {
      absolutePath,
      relativePath,
      byteLength: stat.size,
      modifiedAt: stat.mtime.toISOString(),
    };
  }
}

export async function* walkFilesystem(
  options: WalkFilesystemOptions,
): AsyncGenerator<WalkedFile> {
  yield* walkDirectory(options, options.root);
}
