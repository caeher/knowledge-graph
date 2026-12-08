const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
const FORMULA = /^(?:[\s\u202d\u202e\ufeff]*[=+\-@＝＋－＠]|[\t\r\n])/u;

/** Un número con signo no es una fórmula y debe seguir siendo un número. */
export function isFormulaLike(value: string): boolean {
  return FORMULA.test(value) && !NUMBER.test(value);
}

/** Incluye los textos que ya empezaban por comilla, para poder distinguirlos. */
function needsGuard(value: string): boolean {
  return isFormulaLike(value.replace(/^'+/, ''));
}

export function neutralizeCsvValue(value: string): string {
  return needsGuard(value) ? `'${value}` : value;
}

export function restoreCsvValue(value: string): string {
  return value.startsWith("'") && needsGuard(value.slice(1))
    ? value.slice(1)
    : value;
}

export function encodeCsvField(value: string): string {
  const neutralized = neutralizeCsvValue(value);
  return /[",;\t\n\r]/.test(neutralized)
    ? `"${neutralized.replaceAll('"', '""')}"`
    : neutralized;
}

export function parseCsv(text: string): string[][] {
  const start = text.startsWith('\ufeff') ? 1 : 0;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"' && field === '') {
      quoted = true;
      continue;
    }
    if (char === ',') {
      row.push(restoreCsvValue(field));
      field = '';
      continue;
    }
    if (char === '\n') {
      row.push(restoreCsvValue(field));
      field = '';
      rows.push(row);
      row = [];
      continue;
    }
    if (char === '\r') {
      continue;
    }
    field += char;
  }
  if (quoted) {
    throw new Error('Unterminated quoted CSV field.');
  }
  if (field.length > 0 || row.length > 0) {
    row.push(restoreCsvValue(field));
    rows.push(row);
  }
  return rows;
}

export function stringifyCsv(rows: readonly (readonly string[])[]): string {
  return rows.map((row) => row.map(encodeCsvField).join(',')).join('\n');
}

export function rowsToObjects(
  rows: readonly (readonly string[])[],
): { readonly [column: string]: string }[] {
  const header = rows[0];
  if (header === undefined) {
    return [];
  }
  const records: { readonly [column: string]: string }[] = [];
  for (let index = 1; index < rows.length; index += 1) {
    const row = rows[index];
    // Las hojas de cálculo suelen dejar líneas vacías al final.
    if (row === undefined || row.every((value) => value === '')) {
      continue;
    }
    const record = new Map<string, string>();
    for (let column = 0; column < header.length; column += 1) {
      const name = header[column]?.trim();
      if (name === undefined || name.length === 0) {
        continue;
      }
      record.set(name, row[column] ?? '');
    }
    records.push(Object.fromEntries(record));
  }
  return records;
}
