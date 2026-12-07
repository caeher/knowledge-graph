/** Une palabras cortadas con guion (también opcional) al final de línea. */
export function joinHyphenatedLineBreaks(text: string): string {
  return text.replace(
    /(?<=\p{L})[-\u00AD\u2010][^\S\n]*\r?\n[^\S\n]*(?=\p{Ll})/gu,
    '',
  );
}
