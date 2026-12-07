/** Caracteres que prolongan un identificador alfanumérico (no incluye `+` ni `#`). */
const IDENTIFIER_CONTINUE = /[\p{L}\p{N}_]/u;

/**
 * Comprueba límites de “palabra” para términos de diccionario como `C`, `C++` y `C#`.
 */
export function hasTermWordBoundaries(
  text: string,
  start: number,
  end: number,
): boolean {
  if (start > 0) {
    const before = text[start - 1] ?? '';
    if (IDENTIFIER_CONTINUE.test(before)) {
      return false;
    }
  }
  if (end < text.length) {
    const after = text[end] ?? '';
    if (IDENTIFIER_CONTINUE.test(after)) {
      return false;
    }
  }
  return true;
}
