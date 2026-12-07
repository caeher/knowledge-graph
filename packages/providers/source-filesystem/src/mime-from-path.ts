const MIME_BY_EXTENSION: Readonly<Record<string, string>> = {
  '.md': 'text/markdown',
  '.markdown': 'text/markdown',
  '.txt': 'text/plain',
  '.json': 'application/json',
  '.yaml': 'text/yaml',
  '.yml': 'text/yaml',
  '.html': 'text/html',
  '.htm': 'text/html',
};

export function mimeTypeFromRelativePath(relativePath: string): string {
  const dot = relativePath.lastIndexOf('.');
  if (dot === -1) {
    return 'application/octet-stream';
  }
  const extension = relativePath.slice(dot).toLowerCase();
  return MIME_BY_EXTENSION[extension] ?? 'application/octet-stream';
}
