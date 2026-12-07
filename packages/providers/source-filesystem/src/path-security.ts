import path from 'node:path';

export function resolveRootDirectory(rootDirectory: string): string {
  return path.resolve(rootDirectory);
}

export function isPathInsideRoot(root: string, candidate: string): boolean {
  const normalizedRoot = path.resolve(root);
  const normalizedCandidate = path.resolve(candidate);
  const relative = path.relative(normalizedRoot, normalizedCandidate);
  if (relative === '') {
    return true;
  }
  return (
    relative !== '..' &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

export function toPosixRelativePath(
  root: string,
  absolutePath: string,
): string {
  const relative = path.relative(root, absolutePath);
  return relative.replaceAll('\\', '/');
}

export function fileUriFromRelativePath(relativePath: string): string {
  const segments = relativePath
    .split('/')
    .map((segment) => encodeURIComponent(segment));
  return `file:///${segments.join('/')}`;
}
