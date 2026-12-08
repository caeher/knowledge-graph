import type { ParseCodeFileInput } from '@caeher/knowledge-graph-contracts';

import {
  candidateSourcePaths,
  dirnamePosix,
  joinPosix,
  toPosixPath,
} from './paths.js';

export interface PackageEntry {
  readonly name: string;
  readonly root: string;
  readonly entry?: string | undefined;
}

export function buildPackageIndex(
  files: readonly ParseCodeFileInput[],
): readonly PackageEntry[] {
  const byPath = new Map(files.map((file) => [toPosixPath(file.path), file]));
  const entries: PackageEntry[] = [];
  for (const file of files) {
    const path = toPosixPath(file.path);
    if (!path.endsWith('package.json')) {
      continue;
    }
    try {
      const parsed = JSON.parse(file.content) as {
        name?: string;
        main?: string;
        types?: string;
        exports?: unknown;
      };
      if (typeof parsed.name !== 'string' || parsed.name === '') {
        continue;
      }
      const root = dirnamePosix(path);
      const entry = resolvePackageEntry(root, parsed, byPath);
      entries.push({
        name: parsed.name,
        root,
        ...(entry === undefined ? {} : { entry }),
      });
    } catch {
      continue;
    }
  }
  return entries;
}

function resolvePackageEntry(
  root: string,
  manifest: { main?: string; types?: string; exports?: unknown },
  files: ReadonlyMap<string, ParseCodeFileInput>,
): string | undefined {
  const candidates: string[] = [];
  const exportPath = readExportEntry(manifest.exports);
  if (exportPath !== undefined) {
    candidates.push(exportPath);
  }
  if (typeof manifest.types === 'string') {
    candidates.push(manifest.types);
  }
  if (typeof manifest.main === 'string') {
    candidates.push(manifest.main);
  }
  candidates.push('src/index.ts', 'src/index.js', 'index.ts', 'index.js');
  for (const relative of candidates) {
    const joined = joinPosix(root, relative);
    for (const candidate of candidateSourcePaths(joined)) {
      if (files.has(candidate)) {
        return candidate;
      }
    }
    const srcEquivalent = joined
      .replace('/dist/', '/src/')
      .replace(/\.d\.ts$/u, '.ts')
      .replace(/\.js$/u, '.ts');
    for (const candidate of candidateSourcePaths(srcEquivalent)) {
      if (files.has(candidate)) {
        return candidate;
      }
    }
  }
  return undefined;
}

function readExportEntry(exportsField: unknown): string | undefined {
  if (typeof exportsField === 'string') {
    return exportsField;
  }
  if (exportsField === null || typeof exportsField !== 'object') {
    return undefined;
  }
  const record = exportsField as Record<string, unknown>;
  const dot = record['.'];
  if (typeof dot === 'string') {
    return dot;
  }
  if (dot !== null && typeof dot === 'object') {
    const conditions = dot as Record<string, unknown>;
    for (const key of ['types', 'import', 'default']) {
      const value = conditions[key];
      if (typeof value === 'string') {
        return value;
      }
    }
  }
  return undefined;
}

export function resolvePackageSpecifier(
  specifier: string,
  packages: readonly PackageEntry[],
  fileIndex: ReadonlySet<string>,
): string | undefined {
  const exact = packages.find((entry) => entry.name === specifier);
  if (exact !== undefined) {
    return exact.entry;
  }
  const nested = packages
    .filter((entry) => specifier.startsWith(`${entry.name}/`))
    .sort((left, right) => right.name.length - left.name.length)[0];
  if (nested === undefined) {
    return undefined;
  }
  const rest = specifier.slice(nested.name.length + 1);
  for (const candidate of candidateSourcePaths(joinPosix(nested.root, rest))) {
    if (fileIndex.has(candidate)) {
      return candidate;
    }
  }
  const srcRest = rest.replace(/^dist\//u, 'src/').replace(/\.js$/u, '.ts');
  for (const candidate of candidateSourcePaths(
    joinPosix(nested.root, srcRest),
  )) {
    if (fileIndex.has(candidate)) {
      return candidate;
    }
  }
  return nested.entry;
}
