const WHITESPACE_PATTERN = /\s+/gu;

/**
 * Normaliza una clave canónica para identidad estable: NFKC, mayúsculas y espacios
 * colapsados. Conserva signos significativos (por ejemplo `C++` frente a `C#`).
 */
export function normalizeCanonicalKey(key: string): string {
  const nfkc = key.normalize('NFKC');
  const upper = nfkc.toUpperCase();
  return upper.replace(WHITESPACE_PATTERN, ' ').trim();
}
