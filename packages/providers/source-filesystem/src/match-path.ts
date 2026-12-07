import { minimatch } from 'minimatch';

function normalizePosix(relativePath: string): string {
  return relativePath.replaceAll('\\', '/');
}

export function pathMatchesGlobs(
  relativePath: string,
  globs: readonly string[],
): boolean {
  if (globs.length === 0) {
    return true;
  }
  const normalized = normalizePosix(relativePath);
  return globs.some((pattern) =>
    minimatch(normalized, pattern, {
      dot: true,
      nocase: process.platform === 'win32',
    }),
  );
}

export function shouldIncludeFile(
  relativePath: string,
  include: readonly string[],
  exclude: readonly string[],
): boolean {
  if (!pathMatchesGlobs(relativePath, include)) {
    return false;
  }
  if (exclude.length > 0 && pathMatchesGlobs(relativePath, exclude)) {
    return false;
  }
  return true;
}
