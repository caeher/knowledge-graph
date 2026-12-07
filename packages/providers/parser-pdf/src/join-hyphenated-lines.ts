/** Une palabras cortadas con guión al final de línea dentro de un bloque de texto. */
export function joinHyphenatedLineBreaks(pageText: string): string {
  const lines = pageText.split(/\r?\n/);
  const output: string[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!;
    const trimmedEnd = line.trimEnd();
    if (
      trimmedEnd.endsWith('-') &&
      trimmedEnd.length > 1 &&
      index + 1 < lines.length &&
      lines[index + 1]!.trimStart().length > 0
    ) {
      const withoutHyphen = trimmedEnd.slice(0, -1);
      const next = lines[index + 1]!.trimStart();
      output.push(withoutHyphen + next);
      index += 1;
      continue;
    }
    output.push(line);
  }

  return output.join('\n');
}
