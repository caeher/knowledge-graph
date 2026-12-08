export function toPosixPath(filePath: string): string {
  return filePath.replaceAll('\\', '/');
}

export function dirnamePosix(filePath: string): string {
  const posix = toPosixPath(filePath);
  const index = posix.lastIndexOf('/');
  if (index < 0) {
    return '';
  }
  return posix.slice(0, index);
}

export function joinPosix(base: string, ...parts: readonly string[]): string {
  const tokens: string[] = [];
  for (const part of [base, ...parts]) {
    for (const token of toPosixPath(part).split('/')) {
      if (token === '' || token === '.') {
        continue;
      }
      if (token === '..') {
        tokens.pop();
        continue;
      }
      tokens.push(token);
    }
  }
  return tokens.join('/');
}

export function extensionOf(filePath: string): string | undefined {
  const posix = toPosixPath(filePath);
  const slash = posix.lastIndexOf('/');
  const name = slash < 0 ? posix : posix.slice(slash + 1);
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || dot === name.length - 1) {
    return undefined;
  }
  return name.slice(dot + 1).toLowerCase();
}

export function stripKnownJsExtension(specifier: string): string {
  return specifier.replace(/\.(?:d\.)?(?:[cm]?[jt]sx?)$/u, '');
}

const SOURCE_CANDIDATE_SUFFIXES = [
  '',
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
  '.pyw',
  '/index.ts',
  '/index.tsx',
  '/index.js',
  '/index.jsx',
  '/index.mjs',
  '/index.cjs',
  '/index.py',
  '/__init__.py',
] as const;

export function candidateSourcePaths(resolvedWithoutExt: string): string[] {
  const normalized = toPosixPath(resolvedWithoutExt).replace(/\/$/u, '');
  const stripped = stripKnownJsExtension(normalized);
  const out = new Set<string>();
  for (const suffix of SOURCE_CANDIDATE_SUFFIXES) {
    out.add(`${stripped}${suffix}`);
    if (stripped !== normalized) {
      out.add(`${normalized}${suffix}`);
    }
  }
  return [...out];
}
