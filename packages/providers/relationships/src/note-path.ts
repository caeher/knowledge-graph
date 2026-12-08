import { normalizeCanonicalKey } from '@caeher/knowledge-graph-graph-model';

const NOTE_EXTENSION_PATTERN = /\.(md|markdown|mdx)$/iu;

/** Unifica barras, quita `./` inicial y la extensión de nota, y canónica el resto. */
export function normalizeNotePath(path: string): string {
  const unified = path.replaceAll('\\', '/').replace(/^\.\//u, '');
  const withoutExt = unified.replace(NOTE_EXTENSION_PATTERN, '');
  return normalizeCanonicalKey(withoutExt);
}

export function noteBasename(path: string): string {
  const unified = path.replaceAll('\\', '/');
  const slash = unified.lastIndexOf('/');
  const name = slash >= 0 ? unified.slice(slash + 1) : unified;
  return normalizeNotePath(name);
}

/** Ruta de `target` vista desde la carpeta de `from`; `undefined` si se sale. */
export function resolveRelativePath(
  target: string,
  from: string,
): string | undefined {
  const unified = target.replaceAll('\\', '/');
  if (unified.startsWith('/')) {
    return unified.slice(1);
  }
  const parts = from.replaceAll('\\', '/').split('/').slice(0, -1);
  for (const part of unified.split('/')) {
    if (part === '..') {
      if (parts.pop() === undefined) {
        return undefined;
      }
    } else if (part !== '.' && part !== '') {
      parts.push(part);
    }
  }
  return parts.join('/');
}

export function isExternalLinkTarget(target: string): boolean {
  return /^(?:[a-z][a-z0-9+.-]*:|\/\/)/iu.test(target.trim());
}

export function headingSlug(title: string): string {
  return normalizeCanonicalKey(title).replace(/[^\p{L}\p{N}]+/gu, '-');
}
