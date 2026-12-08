import fs from 'node:fs';
import path from 'node:path';

import { assertNotCancelled } from '@caeher/knowledge-graph-contracts';
import ignore, { type Ignore } from 'ignore';

import { pathMatchesGlobs, shouldIncludeFile } from './match-path.js';
import { toPosixRelativePath } from './path-security.js';

export interface WalkFilesystemOptions {
  readonly root: string;
  readonly include: readonly string[];
  readonly exclude: readonly string[];
  readonly respectGitignore: boolean;
  readonly signal: AbortSignal;
}

export interface WalkedFile {
  readonly relativePath: string;
  readonly byteLength?: number | undefined;
  readonly modifiedAt?: string | undefined;
  readonly skipped?: { readonly reason: string } | undefined;
}

/** Reglas de un `.gitignore`, que solo afectan a su propio directorio. */
interface GitignoreScope {
  readonly directory: string;
  readonly rules: Ignore;
}

function errorCode(error: unknown): string {
  return (error as NodeJS.ErrnoException | undefined)?.code ?? 'unknown error';
}

async function readGitignore(directory: string): Promise<Ignore | undefined> {
  try {
    const contents = await fs.promises.readFile(
      path.join(directory, '.gitignore'),
      'utf8',
    );
    return ignore().add(contents);
  } catch {
    return undefined;
  }
}

function isIgnored(
  absolutePath: string,
  isDirectory: boolean,
  scopes: readonly GitignoreScope[],
): boolean {
  // El archivo más cercano prevalece, también para volver a incluir con `!`.
  for (const { directory, rules } of [...scopes].reverse()) {
    const relative = toPosixRelativePath(directory, absolutePath);
    const result = rules.test(isDirectory ? `${relative}/` : relative);
    if (result.ignored || result.unignored) {
      return result.ignored;
    }
  }
  return false;
}

async function* walkDirectory(
  options: WalkFilesystemOptions,
  directory: string,
  parentScopes: readonly GitignoreScope[],
): AsyncGenerator<WalkedFile> {
  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (directory === options.root) {
      throw error;
    }
    yield {
      relativePath: toPosixRelativePath(options.root, directory),
      skipped: { reason: `Directory cannot be read (${errorCode(error)}).` },
    };
    return;
  }
  entries.sort((left, right) =>
    left.name < right.name ? -1 : left.name > right.name ? 1 : 0,
  );

  let scopes = parentScopes;
  if (options.respectGitignore) {
    const rules = await readGitignore(directory);
    if (rules !== undefined) {
      scopes = [...parentScopes, { directory, rules }];
    }
  }

  for (const entry of entries) {
    // Un listado a medias parecería que se borraron los demás archivos.
    assertNotCancelled(options);
    const absolutePath = path.join(directory, entry.name);
    const relativePath = toPosixRelativePath(options.root, absolutePath);
    const isDirectory = entry.isDirectory();

    if (isIgnored(absolutePath, isDirectory, scopes)) {
      continue;
    }
    if (isDirectory) {
      // `archive/**` excluye todo el contenido: no hace falta recorrerlo.
      const excluded =
        options.exclude.length > 0 &&
        pathMatchesGlobs(`${relativePath}/\u0000`, options.exclude);
      // Los metadatos de Git nunca son documentos.
      const isGitMetadata = options.respectGitignore && entry.name === '.git';
      if (!excluded && !isGitMetadata) {
        yield* walkDirectory(options, absolutePath, scopes);
      }
      continue;
    }
    if (entry.isSymbolicLink()) {
      if (
        options.exclude.length === 0 ||
        !pathMatchesGlobs(relativePath, options.exclude)
      ) {
        yield {
          relativePath,
          skipped: { reason: 'Symbolic links are not allowed.' },
        };
      }
      continue;
    }
    if (
      !entry.isFile() ||
      !shouldIncludeFile(relativePath, options.include, options.exclude)
    ) {
      continue;
    }
    try {
      const stat = await fs.promises.lstat(absolutePath);
      yield {
        relativePath,
        byteLength: stat.size,
        modifiedAt: stat.mtime.toISOString(),
      };
    } catch (error) {
      yield {
        relativePath,
        skipped: { reason: `File cannot be read (${errorCode(error)}).` },
      };
    }
  }
}

export function walkFilesystem(
  options: WalkFilesystemOptions,
): AsyncGenerator<WalkedFile> {
  return walkDirectory(options, options.root, []);
}
