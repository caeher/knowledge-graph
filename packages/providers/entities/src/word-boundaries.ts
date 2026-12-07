/** Caracteres que prolongan un identificador alfanumérico (no incluye `+` ni `#`). */
const IDENTIFIER_CONTINUE = /[\p{L}\p{N}_]/u;

const SYMBOLIC_SUFFIX = /^(?:\+\+|#)(?![\p{L}\p{N}_])/u;

function codePointAt(text: string, index: number): string {
  return String.fromCodePoint(text.codePointAt(index)!);
}

function codePointBefore(text: string, index: number): string {
  return /.$/su.exec(text.slice(Math.max(0, index - 2), index))?.[0] ?? '';
}

/**
 * Comprueba límites de “palabra” para términos de diccionario como `C`, `C++` y `C#`.
 */
export function hasTermWordBoundaries(
  text: string,
  start: number,
  end: number,
): boolean {
  if (start > 0) {
    const before = codePointBefore(text, start);
    if (
      IDENTIFIER_CONTINUE.test(before) &&
      IDENTIFIER_CONTINUE.test(codePointAt(text, start))
    ) {
      return false;
    }
  }
  if (end < text.length) {
    if (IDENTIFIER_CONTINUE.test(codePointAt(text, end))) {
      return false;
    }
    // `C` no aparece en `C++` ni en `C#`, aunque el diccionario no los incluya.
    if (
      IDENTIFIER_CONTINUE.test(codePointBefore(text, end)) &&
      SYMBOLIC_SUFFIX.test(text.slice(end, end + 3))
    ) {
      return false;
    }
  }
  return true;
}
